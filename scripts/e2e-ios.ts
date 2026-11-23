/**
 * `npm run e2e:ios` (spec Testing strategy). Prebuilds when `ios/` is missing, runs
 * `pod install` and `check-pods`, builds Debug for the simulator, boots iPhone 17 Pro and
 * installs the app, starts the Firebase Auth emulator, `wrangler dev` (fresh local D1),
 * Metro, and the room bot, runs every Maestro flow in `apps/mobile/e2e`, and stops it all.
 */
import { type ChildProcess, spawn, spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createWriteStream, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnGroup, stopGroup, waitFor } from "./dev-stack";
import { startBot } from "./e2e-bot";

const SIMULATOR = "iPhone 17 Pro";
// Fixed by the app's config.ts (API_URL, AUTH_EMULATOR_PORT) and Metro's default.
const API_PORT = 8787;
const AUTH_PORT = 9099;
const METRO_PORT = 8081;
const BOT_PORT = 8790;

const root = fileURLToPath(new URL("../", import.meta.url));
const mobile = join(root, "apps/mobile");
const ios = join(mobile, "ios");
const server = join(root, "apps/server");
const app = join(ios, "build/Build/Products/Debug-iphonesimulator/Trios.app");
const maestro = join(homedir(), ".maestro/bin/maestro");

function run(cmd: string, args: string[], opts: SpawnSyncOptions = {}): void {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} exited with ${r.status ?? r.signal}`);
}

/** Runs to `log`. `echo` streams every line; otherwise a heartbeat keeps the console alive. */
function runLogged(cmd: string, args: string[], cwd: string, log: string, echo: boolean) {
  console.log(`\n$ ${cmd} ${args.join(" ")}  (log: ${log})`);
  const out = createWriteStream(log);
  const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [child.stdout, child.stderr]) {
    s.on("data", (d: Buffer) => {
      out.write(d);
      if (echo) process.stdout.write(d);
    });
  }
  const started = Date.now();
  const beat = echo
    ? undefined
    : setInterval(
        () => console.log(`${cmd}: running ${Math.round((Date.now() - started) / 1000)} s`),
        30_000,
      );
  return new Promise<void>((resolve, reject) =>
    child.on("close", (code) => {
      clearInterval(beat);
      out.end(() => {
        if (code === 0) return resolve();
        if (!echo) console.error(readFileSync(log, "utf8").split("\n").slice(-60).join("\n"));
        reject(new Error(`${cmd} exited with ${code}`));
      });
    }),
  );
}

function assertPortFree(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const sock = createConnection({ host: "127.0.0.1", port });
    sock.on("connect", () => {
      sock.destroy();
      reject(new Error(`port ${port} is in use; stop whatever holds it and rerun`));
    });
    sock.on("error", () => resolve());
  });
}

function simulatorUdid(): { udid: string; booted: boolean } {
  const r = spawnSync("xcrun", ["simctl", "list", "devices", "available", "-j"], {
    encoding: "utf8",
  });
  const devices = Object.values(
    JSON.parse(r.stdout).devices as Record<string, { name: string; state: string; udid: string }[]>,
  ).flat();
  const d = devices.find((x) => x.name === SIMULATOR);
  if (!d) throw new Error(`no available simulator named ${SIMULATOR}`);
  return { booted: d.state === "Booted", udid: d.udid };
}

async function build(): Promise<void> {
  if (!existsSync(join(ios, "Podfile"))) {
    run("npx", ["expo", "prebuild", "--platform", "ios", "--no-install"], {
      cwd: mobile,
      env: { ...process.env, CI: "1" },
    });
  }
  await runLogged("pod", ["install"], ios, join(ios, "pod-install.log"), true);
  run("node", [join(root, "scripts/check-pods.mjs")]);
  await runLogged(
    "xcodebuild",
    [
      ...["-workspace", "Trios.xcworkspace", "-scheme", "Trios", "-configuration", "Debug"],
      ...["-sdk", "iphonesimulator", "-destination", `platform=iOS Simulator,name=${SIMULATOR}`],
      ...["-derivedDataPath", "build", "build"],
    ],
    ios,
    join(ios, "xcodebuild.log"),
    false,
  );
}

async function main(): Promise<number> {
  for (const port of [API_PORT, AUTH_PORT, METRO_PORT, BOT_PORT]) await assertPortFree(port);
  await build();

  const sim = simulatorUdid();
  if (!sim.booted) run("xcrun", ["simctl", "boot", sim.udid]);
  run("xcrun", ["simctl", "bootstatus", sim.udid, "-b"]);
  run("xcrun", ["simctl", "install", sim.udid, app]);

  const persist = mkdtempSync(join(tmpdir(), "trios-e2e-"));
  const children: ChildProcess[] = [];
  let bot: { close(): void } | undefined;
  const stop = () => {
    bot?.close();
    children.forEach(stopGroup);
    rmSync(persist, { force: true, recursive: true });
    if (!sim.booted) spawnSync("xcrun", ["simctl", "shutdown", sim.udid], { stdio: "inherit" });
  };
  process.once("SIGINT", () => {
    stop();
    process.exit(130);
  });
  try {
    const env = { ...process.env, CI: "1" };
    children.push(
      spawnGroup(
        "npx",
        ["firebase", "emulators:start", "--only", "auth", "--project", "demo-trios"],
        { cwd: root, env },
      ),
    );
    run(
      "npx",
      ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", persist],
      {
        cwd: server,
        env,
      },
    );
    children.push(
      spawnGroup(
        "npx",
        [
          ...["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(API_PORT)],
          ...["--persist-to", persist, "--var", "AUTH_EMULATOR:true"],
          // The emulator signs tokens for demo-trios, whatever the real project id is.
          ...["--var", "FIREBASE_PROJECT_ID:demo-trios"],
          "--show-interactive-dev-session=false",
        ],
        { cwd: server, env },
      ),
    );
    children.push(
      spawnGroup("npx", ["expo", "start", "--port", String(METRO_PORT)], { cwd: mobile, env }),
    );
    await waitFor(`http://127.0.0.1:${AUTH_PORT}/`, 120_000);
    await waitFor(`http://127.0.0.1:${API_PORT}/health`);
    await waitFor(`http://127.0.0.1:${METRO_PORT}/status`, 120_000);
    // Compile the bundle once up front so the first flow's launch does not wait on Metro.
    console.log("\nWarming the Metro bundle");
    await waitFor(
      `http://127.0.0.1:${METRO_PORT}/.expo/.virtual-metro-entry.bundle?platform=ios&dev=true&minify=false`,
      600_000,
    );
    bot = await startBot(`http://127.0.0.1:${API_PORT}`, BOT_PORT);

    const flows = join(mobile, "e2e");
    // Async, so the in-process bot keeps serving while Maestro runs.
    const flowRun = spawn(
      maestro,
      ["--device", sim.udid, "test", "-e", `BOT_URL=http://127.0.0.1:${BOT_PORT}`, flows],
      { stdio: "inherit" },
    );
    return await new Promise<number>((resolve) =>
      flowRun.on("close", (code) => resolve(code ?? 1)),
    );
  } finally {
    stop();
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e);
    process.exit(1);
  },
);
