import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { basePath } from "../src/links";

describe("universal links (req 43)", () => {
  it("serves the AASA JSON without auth", async () => {
    const res = await exports.default.fetch("http://x/.well-known/apple-app-site-association");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      applinks: {
        details: [
          {
            appIDs: ["XXXXXXXXXX.me.akshath.set"],
            components: [{ "/": "/c/*" }, { "/": "/r/*" }, { "/": "/u/*" }],
          },
        ],
      },
    });
  });

  it.each([
    ["/r/ABCD", "set://r/ABCD"],
    ["/c/ch_123", "set://c/ch_123"],
    ["/u/alice", "set://u/alice"],
  ])("renders the fallback page for %s", async (path, appUrl) => {
    const res = await exports.default.fetch(`http://x${path}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("<h1>Set</h1>");
    expect(html).toContain(`<a href="${appUrl}">Open in app</a>`);
    expect(html).toContain("https://testflight.apple.com/join/");
  });

  it("escapes the path in the fallback page", async () => {
    const html = await (await exports.default.fetch(`http://x/u/a"onmouseover="x`)).text();
    expect(html).not.toContain(`"onmouseover="`);
  });

  it("serves the privacy policy without auth", async () => {
    const res = await exports.default.fetch("http://x/privacy");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<h1>Set privacy policy</h1>");
  });

  it("reads the hosting path from DOMAIN", () => {
    expect(basePath({ DOMAIN: "akshath.me/set" })).toBe("/set");
    expect(basePath({ DOMAIN: "akshath.me/set/" })).toBe("/set");
    expect(basePath({ DOMAIN: "set.example" })).toBe("");
  });

  it("leaves deeper and unknown paths to the API", async () => {
    expect((await exports.default.fetch("http://x/r/ABCD/extra")).status).toBe(401);
    expect((await exports.default.fetch("http://x/x/ABCD")).status).toBe(401);
  });
});
