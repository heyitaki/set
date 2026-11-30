test("the root layout wraps the app with fingerprint updates", () => {
  const wrapped = () => null;
  const wrap = jest.fn(() => () => wrapped);
  jest.isolateModules(() => {
    jest.doMock("expo-router", () => ({}));
    jest.doMock("@hot-updater/react-native", () => ({
      HotUpdater: {
        init: () => ({
          getManifest: () => ({ bundleId: "built-in" }),
          getMinBundleId: () => "built-in",
          wrap,
        }),
      },
    }));
    const layout = jest.requireActual<typeof import("../app/_layout")>("../app/_layout");
    expect(wrap).toHaveBeenCalledTimes(1);
    expect(wrap).toHaveBeenCalledWith({ updateStrategy: "fingerprint" });
    expect(layout.default).toBe(wrapped);
  });
});
