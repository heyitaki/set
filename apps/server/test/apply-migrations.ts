import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS!);
import { beforeEach } from "vitest";
beforeEach((ctx) => console.log("PROBE start", ctx.task.file?.name, ">", ctx.task.name, Date.now()));
