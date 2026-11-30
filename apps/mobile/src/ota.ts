import { HotUpdater } from "@hot-updater/react-native";
import { HOT_UPDATER_API_KEY, HOT_UPDATER_URL } from "./config";

// Req 41: OTA update checks send the client API key, and are skipped when the update server URL
// or the key is empty.
export const hotUpdater =
  HOT_UPDATER_URL && HOT_UPDATER_API_KEY
    ? HotUpdater.init({
        baseURL: HOT_UPDATER_URL,
        requestHeaders: { "x-api-key": HOT_UPDATER_API_KEY },
      })
    : null;

let label: string | undefined;

/**
 * What Settings shows for the JS bundle this launch runs: "Update 3f9a2c1" for an over-the-air
 * bundle, "Built in" for the one inside the build, undefined when updates are off or hot-updater
 * cannot say.
 */
export const bundleLabel = () => label;

async function readBundleLabel(updater: NonNullable<typeof hotUpdater>) {
  // The manifest is the launched bundle's. getBundleId() names the release picked for the next
  // start, which is a newer one as soon as it has downloaded.
  const { bundleId } = updater.getManifest();
  if (bundleId === updater.getMinBundleId()) return "Built in";
  const { activeSelection, stableSelection } = await updater.getActiveUpdateState();
  const release = [activeSelection, stableSelection].find((s) => s?.bundleId === bundleId);

  // The end of the release ID `hot-updater deploy` prints. Ids are UUIDv7: they start with a
  // timestamp that updates published minutes apart share, and end in random characters.
  return `Update ${(release?.releaseId ?? bundleId).slice(-7)}`;
}

// Read while the app starts: once an update check rolls back to the bundle inside the build,
// hot-updater reports that one for the rest of the launch. A failed read only costs Settings the
// label.
if (hotUpdater) {
  void readBundleLabel(hotUpdater).then(
    (read) => (label = read),
    () => {},
  );
}
