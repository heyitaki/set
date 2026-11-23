import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// req 41: the OTA Worker under wrangler dev with local D1/R2, and the config it depends on.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const config = "apps/ota/wrangler.jsonc";
const read = (path: string) => readFileSync(join(root, path), "utf8");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer().listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

describe("OTA Worker", () => {
  let dev: ChildProcess;
  let base: string;
  const persist = mkdtempSync(join(tmpdir(), "trios-ota-"));

  beforeAll(async () => {
    const wranglerEnv = { ...process.env, CI: "true" };
    const migrate = spawnSync(
      "npx",
      [
        "wrangler",
        "d1",
        "migrations",
        "apply",
        "DB",
        "--local",
        "-c",
        config,
        "--persist-to",
        persist,
      ],
      { cwd: root, env: wranglerEnv, stdio: "inherit" },
    );
    expect(migrate.status).toBe(0);
    const [port, inspector] = [await freePort(), await freePort()];
    base = `http://127.0.0.1:${port}`;
    // Its own process group, so one kill stops wrangler and its workerd child.
    dev = spawn(
      "npx",
      [
        "wrangler",
        "dev",
        "-c",
        config,
        "--ip",
        "127.0.0.1",
        "--port",
        String(port),
        "--inspector-port",
        String(inspector),
        "--persist-to",
        persist,
        "--show-interactive-dev-session=false",
      ],
      { cwd: root, env: wranglerEnv, detached: true, stdio: ["ignore", "inherit", "inherit"] },
    );
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      try {
        await fetch(`${base}/version`);
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    throw new Error("OTA wrangler dev never came up");
  });

  afterAll(() => {
    try {
      process.kill(-dev.pid!, "SIGTERM");
    } catch {
      // Already gone.
    }
    rmSync(persist, { force: true, recursive: true });
  });

  it("serves /version without a key", async () => {
    const res = await fetch(`${base}/version`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ version: expect.any(String) });
  });

  it("refuses an update-catalog request without a key", async () => {
    const res = await fetch(`${base}/release-catalogs/app-version/ios/production/1.0.0`);
    expect(res.status).toBe(401);
  });
});

describe("OTA config", () => {
  it("points wrangler's main at the re-export entry", () => {
    expect(read(config)).toMatch(/"main":\s*"src\/index\.js"/);
    const entry = read("apps/ota/src/index.js");
    expect(entry).toContain(
      'export { default } from "../../../node_modules/@hot-updater/cloudflare/worker/dist/index.js"',
    );
  });

  it("keeps hot-updater init out of the setup docs", () => {
    expect(read("docs/SETUP.md")).not.toContain("hot-updater init");
  });

  it("lists apiKeys() in the app's hot-updater plugins", () => {
    expect(read("apps/mobile/hot-updater.config.ts")).toMatch(/plugins:\s*\[[^\]]*apiKeys\(\)/);
  });
});
