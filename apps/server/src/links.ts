import type { Env } from "./index";

// Placeholder until the owner creates the TestFlight public link (docs/SETUP.md).
const TESTFLIGHT_URL = "https://testflight.apple.com/join/XXXXXXXX";

const LINK_KINDS = { c: "challenge", r: "room", u: "profile" } as const;

/** DOMAIN's path part without a trailing slash: "/set" for "akshath.me/set", "" for a bare host. */
export function basePath(env: Pick<Env, "DOMAIN">): string {
  return new URL(`https://${env.DOMAIN}`).pathname.replace(/\/$/, "");
}

/** Universal links for the three shareable paths (req 43). */
export function appleAppSiteAssociation(env: Env): Response {
  return Response.json({
    applinks: {
      details: [
        {
          appIDs: [`${env.APPLE_TEAM_ID}.${env.BUNDLE_ID}`],
          components: Object.keys(LINK_KINDS).map((k) => ({ "/": `${basePath(env)}/${k}/*` })),
        },
      ],
    },
  });
}

/** The HTML page a link opens when the app is not installed, or null for other paths. */
export function linkFallbackPage(pathname: string, env: Env): Response | null {
  const m = /^\/([cru])\/([^/]+)$/.exec(pathname);
  if (!m) return null;
  const kind = LINK_KINDS[m[1] as keyof typeof LINK_KINDS];
  // The app's URL scheme is its lowercased name (SCHEME in apps/mobile/src/config.ts).
  const appUrl = `${env.APP_NAME.toLowerCase()}://${m[1]}/${m[2]}`;
  const name = escapeHtml(env.APP_NAME);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
</head>
<body style="font-family: -apple-system, system-ui, sans-serif; text-align: center; padding: 3rem 1rem">
<h1>${name}</h1>
<p>You were sent a ${kind} link.</p>
<p><a href="${escapeHtml(appUrl)}">Open in app</a></p>
<p><a href="${TESTFLIGHT_URL}">Get ${name} on TestFlight</a></p>
</body>
</html>
`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

/** The privacy policy that the Meta app and TestFlight listing link to. */
export function privacyPage(env: Env): Response {
  const name = escapeHtml(env.APP_NAME);
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} privacy policy</title>
</head>
<body style="font-family: -apple-system, system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>${name} privacy policy</h1>
<p>${name} is a card game shared with a small group of friends through TestFlight.</p>
<p>When you sign in (Apple, Google, Facebook, or email), the app stores your account id, the username you choose, your game results, your friends list, and a push notification token. Sign-in itself is handled by Firebase Authentication. Crash reports go to Sentry, and gameplay events tied to your account id go to PostHog for product analytics. Nothing is sold or shared with anyone else.</p>
<p>From Facebook Login the app reads only your public profile and email address, and uses them only to sign you in.</p>
<p>To delete your data, use Delete account in the app's Settings. That removes your account, results, friends, and ratings. You can also email the developer at the address on the app's TestFlight page.</p>
</body>
</html>
`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
