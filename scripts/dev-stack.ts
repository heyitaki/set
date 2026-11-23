/** Local stand-ins shared by `bench:room` and `e2e:ios`. */
import { type ChildProcess, spawn, type SpawnOptions } from "node:child_process";
import { createServer } from "node:net";

const b64url = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** An unsigned token shaped like the Firebase Auth emulator's (accepted under AUTH_EMULATOR). */
export function emulatorToken(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    aud: "demo-trios",
    exp: now + 3600,
    iat: now - 1,
    iss: "https://securetoken.google.com/demo-trios",
    sub: uid,
  };
  return `${b64url({ alg: "none", typ: "JWT" })}.${b64url(claims)}.`;
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer().listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

/** Resolves once `url` answers 2xx; throws after `ms`. */
export async function waitFor(url: string, ms = 60_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${url} never answered`);
}

/** Spawns in its own process group, so `stopGroup` also stops grandchildren (workerd, java). */
export function spawnGroup(cmd: string, args: string[], opts: SpawnOptions = {}): ChildProcess {
  return spawn(cmd, args, { detached: true, stdio: ["ignore", "inherit", "inherit"], ...opts });
}

export function stopGroup(child: ChildProcess): void {
  try {
    process.kill(-child.pid!, "SIGTERM");
  } catch {
    // Already gone.
  }
}
