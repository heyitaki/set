// Re-exports only the prebuilt worker's default export: wrangler rejects the prebuilt file as `main`
// because it also exports a string. The package's exports map does not expose this file (its
// `./worker` subpath is the D1/R2 plugin API), so it is imported by relative path.
export { default } from "../../../node_modules/@hot-updater/cloudflare/worker/dist/index.js";
