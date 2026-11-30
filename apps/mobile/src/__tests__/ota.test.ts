const BUILT_IN = "019ab4c2-6d00-7000-8000-000000000000";

// Two published updates. A release has its own id and points at a bundle.
const RUNNING = {
  bundleId: "019ac1f0-5d2e-7000-8000-5c1d0a4e7b22",
  releaseId: "019ac1f0-5d2e-7b6a-9c41-8e2d73f9a2c1",
};
const NEWER = {
  bundleId: "019ac2aa-11f3-7000-8000-9e3b6f18c04d",
  releaseId: "019ac2aa-11f3-7d05-8a10-4b7e09c5d6e7",
};
const realConfig = jest.requireActual<typeof import("../config")>("../config");

type Selection = { bundleId: string; releaseId: string | null } | null;
type Updater = {
  getManifest: () => { bundleId: string };
  getActiveUpdateState?: () => Promise<{
    activeSelection: Selection;
    stableSelection: Selection;
  }>;
};

/** The module as one launch leaves it, given what hot-updater answers while the app starts. */
async function startUp(updater: Updater | null, config: object = realConfig) {
  let ota!: typeof import("../ota");
  jest.isolateModules(() => {
    jest.doMock("../config", () => config);
    jest.doMock("@hot-updater/react-native", () => ({
      HotUpdater: { init: () => ({ getMinBundleId: () => BUILT_IN, ...updater }) },
    }));
    ota = jest.requireActual<typeof import("../ota")>("../ota");
  });

  // Long enough for the reads to settle, and for jest to fail the test on a rejection nobody
  // handled.
  await new Promise((resolve) => setTimeout(resolve));
  return ota;
}

/**
 * The label for a launch of the bundle `launched`. `active` is the release hot-updater has picked
 * for the next start, `stable` the last one that started cleanly.
 */
async function label(launched: string, active: Selection = null, stable: Selection = null) {
  const ota = await startUp({
    getManifest: () => ({ bundleId: launched }),
    getActiveUpdateState: async () => ({ activeSelection: active, stableSelection: stable }),
  });
  return ota.bundleLabel();
}

test("an over-the-air update is named by the end of its release id", async () => {
  expect(await label(RUNNING.bundleId, RUNNING, RUNNING)).toBe("Update 3f9a2c1");
});

test("an update downloaded for the next start does not rename the one running", async () => {
  expect(await label(RUNNING.bundleId, NEWER, RUNNING)).toBe("Update 3f9a2c1");
});

test("an update with no known release is named by its bundle id", async () => {
  expect(await label(RUNNING.bundleId, NEWER)).toBe("Update a4e7b22");
  expect(await label(RUNNING.bundleId, { bundleId: RUNNING.bundleId, releaseId: null })).toBe(
    "Update a4e7b22",
  );
});

test("the bundle inside the build is called built in, whatever release is selected", async () => {
  expect(await label(BUILT_IN)).toBe("Built in");
  expect(await label(BUILT_IN, RUNNING, RUNNING)).toBe("Built in");
});

test("a failing hot-updater read leaves the label out and lets the app start", async () => {
  const failing = () => {
    throw new Error("native read failed");
  };
  expect((await startUp({ getManifest: failing })).bundleLabel()).toBeUndefined();
  const ota = await startUp({
    getManifest: () => ({ bundleId: RUNNING.bundleId }),
    getActiveUpdateState: () => Promise.reject(new Error("native read failed")),
  });
  expect(ota.bundleLabel()).toBeUndefined();
});

test("with updates off there is no updater and no label", async () => {
  for (const config of [
    { ...realConfig, HOT_UPDATER_URL: "" },
    { ...realConfig, HOT_UPDATER_API_KEY: "" },
  ]) {
    const ota = await startUp(null, config);
    expect(ota.hotUpdater).toBeNull();
    expect(ota.bundleLabel()).toBeUndefined();
  }
});
