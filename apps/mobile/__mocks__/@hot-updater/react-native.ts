// hot-updater's native module is missing under jest. The updater here runs the bundle inside the
// build: for that one hot-updater reports the build's own id.
const BUILT_IN = "019ab4c2-6d00-7000-8000-000000000000";
const updater = {
  getManifest: () => ({ bundleId: BUILT_IN }),
  getMinBundleId: () => BUILT_IN,
  wrap: () => (component: unknown) => component,
};
export const HotUpdater = { init: () => updater };
