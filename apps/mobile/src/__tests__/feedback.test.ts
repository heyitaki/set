import type * as ReactNative from "react-native";
import type * as ExpoAudio from "expo-audio";
import type * as ExpoHaptics from "expo-haptics";
import type * as Feedback from "../feedback";
import type * as Settings from "../settings";

// jest-expo gives every asset the same module; distinct ids tell the pools apart.
jest.mock("../../assets/sounds/miss.wav", () => "miss.wav");
jest.mock("../../assets/sounds/set.wav", () => "set.wav");
jest.mock("expo-haptics", () => ({
  ImpactFeedbackStyle: { Light: "light", Heavy: "heavy" },
  NotificationFeedbackType: { Error: "error", Success: "success" },
  impactAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
}));
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn((source: string) => {
    const player = {
      source,
      pause: jest.fn(),
      remove: jest.fn(),
      play: jest.fn(),
      addListener: jest.fn(),
      rewound: () => {},
      rewindFailed: () => {},
      seekTo: jest.fn(
        () =>
          new Promise<void>((resolve, reject) => {
            player.rewound = resolve;
            player.rewindFailed = () => reject(new Error("seek"));
          }),
      ),
    };
    return player;
  }),
  setAudioModeAsync: jest.fn(async () => {}),
  setIsAudioActiveAsync: jest.fn(async () => {}),
}));

type Player = {
  addListener: jest.Mock;
  pause: jest.Mock;
  remove: jest.Mock;
  source: string;
  play: jest.Mock;
  rewindFailed(): void;
  rewound(): void;
  seekTo: jest.Mock;
};

const status = (p: Player, s: Partial<ExpoAudio.AudioStatus>) =>
  p.addListener.mock.calls.forEach(([, fn]) => fn(s));

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** A fresh module each time: the pools and the audio mode last as long as it does. */
function load() {
  jest.resetModules();
  const audio = jest.requireMock<typeof ExpoAudio>("expo-audio");
  const haptics = jest.requireMock<typeof ExpoHaptics>("expo-haptics");
  const { AppState } = jest.requireActual<typeof ReactNative>("react-native");
  let onAppState: (s: ReactNative.AppStateStatus) => void = () => {};
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
    onAppState = fn;
    return { remove: () => {} } as ReactNative.NativeEventSubscription;
  });
  const { updateSettings } = jest.requireActual<typeof Settings>("../settings");
  const { feedback, preloadFeedback } = jest.requireActual<typeof Feedback>("../feedback");
  updateSettings({ haptics: true, sounds: true });
  const created = jest.mocked(audio.createAudioPlayer);
  const players = (source?: string) =>
    created.mock.results
      .map((r) => r.value as unknown as Player)
      .filter((p) => source === undefined || p.source === source);
  const plays = (source?: string) => players(source).map((p) => p.play.mock.calls.length);
  return {
    appState: (s: ReactNative.AppStateStatus) => onAppState(s),
    audio,
    created,
    feedback,
    haptics,
    players,
    plays,
    preloadFeedback,
    updateSettings,
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

test("every game start sets and activates the mixing session; the voices load once, silent", async () => {
  const { audio, created, players, plays, preloadFeedback } = load();
  jest.mocked(audio.setAudioModeAsync).mockRejectedValueOnce(new Error("session busy"));
  preloadFeedback();
  await flush();
  expect(audio.setIsAudioActiveAsync).not.toHaveBeenCalled();
  preloadFeedback();
  await flush();
  expect(audio.setAudioModeAsync).toHaveBeenCalledTimes(2);
  expect(audio.setAudioModeAsync).toHaveBeenLastCalledWith({
    interruptionMode: "mixWithOthers",
    playsInSilentMode: false,
  });
  expect(jest.mocked(audio.setIsAudioActiveAsync).mock.calls).toEqual([[true]]);
  expect(players("miss.wav")).toHaveLength(3);
  expect(players("set.wav")).toHaveLength(3);
  for (const call of created.mock.calls) expect(call[1]).toEqual({ keepAudioSessionActive: true });
  expect(plays()).toEqual([0, 0, 0, 0, 0, 0]);
});

test("a game with sounds off loads nothing; the next one with sounds on loads", async () => {
  const { audio, created, preloadFeedback, updateSettings } = load();
  updateSettings({ sounds: false });
  preloadFeedback();
  await flush();
  expect(created).not.toHaveBeenCalled();
  expect(audio.setAudioModeAsync).not.toHaveBeenCalled();
  updateSettings({ sounds: true });
  preloadFeedback();
  await flush();
  expect(created).toHaveBeenCalledTimes(6);
});

test("each sound starts one voice inside the call, and only while sounds are on", async () => {
  const { feedback, plays, preloadFeedback, updateSettings } = load();
  preloadFeedback();
  await flush();
  updateSettings({ sounds: false });
  feedback.set();
  feedback.miss();
  expect(plays()).toEqual([0, 0, 0, 0, 0, 0]);
  updateSettings({ sounds: true });
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 0, 0]);
  expect(plays("miss.wav")).toEqual([0, 0, 0]);
  feedback.miss();
  expect(plays("miss.wav")).toEqual([1, 0, 0]);
});

test("a voice is reused only once its chime has ended and its rewind to exact zero has landed", async () => {
  const { feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  const [a] = players("set.wav");
  feedback.set();
  status(a, { didJustFinish: false, playing: true });
  expect(a.seekTo).not.toHaveBeenCalled();
  status(a, { didJustFinish: true });
  expect(a.seekTo.mock.calls).toEqual([[0, 0, 0]]);
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 1, 0]);
  a.rewound();
  await flush();
  feedback.set();
  expect(plays("set.wav")).toEqual([2, 1, 0]);
});

test("a failed rewind leaves its voice out, and a burst past the pool adds a voice", async () => {
  const { feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  const [a] = players("set.wav");
  for (let i = 0; i < 3; i++) feedback.set();
  status(a, { didJustFinish: true });
  a.rewindFailed();
  await flush();
  feedback.set();
  const [, , , d] = players("set.wav");
  expect(plays("set.wav")).toEqual([1, 1, 1, 1]);
  // The added voice joins the pool.
  status(d, { didJustFinish: true });
  d.rewound();
  await flush();
  feedback.set();
  expect(players("set.wav")).toHaveLength(4);
  expect(d.play).toHaveBeenCalledTimes(2);
});

test("every haptic is called within its feedback call, ahead of the sound, and obeys its setting", async () => {
  const { feedback, haptics, players, preloadFeedback, updateSettings } = load();
  preloadFeedback();
  await flush();
  const { impactAsync, notificationAsync } = jest.mocked(haptics);
  feedback.tap();
  expect(impactAsync.mock.calls).toEqual([["light"]]);
  feedback.miss();
  expect(notificationAsync.mock.calls).toEqual([["error"]]);
  feedback.set();
  expect(impactAsync.mock.calls).toEqual([["light"], ["heavy"]]);
  expect(notificationAsync.mock.calls).toEqual([["error"], ["success"]]);
  expect(notificationAsync.mock.invocationCallOrder[1]).toBeLessThan(
    players("set.wav")[0].play.mock.invocationCallOrder[0],
  );
  jest.mocked(impactAsync).mockClear();
  jest.mocked(notificationAsync).mockClear();
  updateSettings({ haptics: false });
  feedback.tap();
  feedback.miss();
  feedback.set();
  expect(impactAsync).not.toHaveBeenCalled();
  expect(notificationAsync).not.toHaveBeenCalled();
});

test("a burst past eight voices drops the chime", async () => {
  const { feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  for (let i = 0; i < 10; i++) feedback.set();
  expect(players("set.wav")).toHaveLength(8);
  expect(plays("set.wav")).toEqual(Array(8).fill(1));
});

test("leaving the app discards the chime it cuts off, and coming back refills the pool", async () => {
  const { appState, feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  const [a, b] = players("set.wav");
  feedback.set();
  appState("inactive");
  expect(a.pause).toHaveBeenCalledTimes(1);
  expect(a.remove).toHaveBeenCalledTimes(1);
  expect(b.remove).not.toHaveBeenCalled();
  appState("background");
  expect(a.remove).toHaveBeenCalledTimes(1);
  appState("active");
  expect(players("set.wav")).toHaveLength(4);
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 1, 0, 0]);
});

test("chimes wait for the first ambient mode resolution while haptics still fire", async () => {
  const { audio, feedback, haptics, plays, preloadFeedback } = load();
  let configured = () => {};
  jest.mocked(audio.setAudioModeAsync).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        configured = resolve;
      }),
  );
  feedback.set();
  expect(audio.createAudioPlayer).not.toHaveBeenCalled();
  preloadFeedback();
  feedback.set();
  feedback.miss();
  await flush();
  expect(plays()).toEqual([0, 0, 0, 0, 0, 0]);
  expect(haptics.impactAsync).toHaveBeenCalledTimes(2);
  expect(haptics.notificationAsync).toHaveBeenCalledTimes(3);
  configured();
  await flush();
  expect(plays()).toEqual([0, 0, 0, 0, 0, 0]);
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 0, 0]);
});

test("a rejected mode drops chimes until a success, and a later rejection keeps them enabled", async () => {
  const { audio, feedback, plays, preloadFeedback } = load();
  jest.mocked(audio.setAudioModeAsync).mockRejectedValueOnce(new Error("mode"));
  preloadFeedback();
  await flush();
  feedback.set();
  feedback.miss();
  expect(plays()).toEqual([0, 0, 0, 0, 0, 0]);
  preloadFeedback();
  await flush();
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 0, 0]);
  jest.mocked(audio.setAudioModeAsync).mockRejectedValueOnce(new Error("mode"));
  preloadFeedback();
  feedback.miss();
  await flush();
  feedback.set();
  expect(plays("miss.wav")).toEqual([1, 0, 0]);
  expect(plays("set.wav")).toEqual([1, 1, 0]);
});

test("activation failure leaves chimes enabled under the configured ambient mode", async () => {
  const { audio, feedback, plays, preloadFeedback } = load();
  jest.mocked(audio.setIsAudioActiveAsync).mockRejectedValueOnce(new Error("activation"));
  preloadFeedback();
  await flush();
  feedback.set();
  expect(plays("set.wav")).toEqual([1, 0, 0]);
});

test.each(["unfinished", "pending rewind", "failed rewind"])(
  "a voice with %s is discarded and replaced after 1.5 seconds",
  async (condition) => {
    const { feedback, players, preloadFeedback } = load();
    preloadFeedback();
    await flush();
    const [a] = players("set.wav");
    feedback.set();
    if (condition !== "unfinished") status(a, { didJustFinish: true });
    if (condition === "failed rewind") a.rewindFailed();
    await flush();
    jest.advanceTimersByTime(1499);
    expect(a.remove).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(a.pause).toHaveBeenCalledTimes(1);
    expect(a.remove).toHaveBeenCalledTimes(1);
    expect(players("set.wav")).toHaveLength(4);
    const seeks = a.seekTo.mock.calls.length;
    status(a, { didJustFinish: true });
    a.rewound();
    await flush();
    expect(a.seekTo).toHaveBeenCalledTimes(seeks);
    for (let i = 0; i < 3; i++) feedback.set();
    expect(a.play).toHaveBeenCalledTimes(1);
    expect(players("set.wav")[3].play).toHaveBeenCalledTimes(1);
    expect(players("set.wav")).toHaveLength(4);
  },
);

test("a stranded voice is not replaced once sounds are off", async () => {
  const { feedback, players, preloadFeedback, updateSettings } = load();
  preloadFeedback();
  await flush();
  feedback.set();
  updateSettings({ sounds: false });
  jest.advanceTimersByTime(1500);
  expect(players("set.wav")[0].remove).toHaveBeenCalledTimes(1);
  expect(players("set.wav")).toHaveLength(3);
});

test("a reused voice survives its first play's timer and expires on its own deadline", async () => {
  const { feedback, players, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  const [a] = players("set.wav");
  feedback.set();
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(500);
  status(a, { didJustFinish: true });
  a.rewound();
  await flush();
  expect(jest.getTimerCount()).toBe(0);
  feedback.set();
  expect(a.play).toHaveBeenCalledTimes(2);
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(1000);
  expect(a.remove).not.toHaveBeenCalled();
  jest.advanceTimersByTime(500);
  expect(a.remove).toHaveBeenCalledTimes(1);
});

test("leaving clears expiry and ignores late events and rewinds on the discarded voice", async () => {
  const { appState, feedback, players, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  const [a] = players("set.wav");
  feedback.set();
  status(a, { didJustFinish: true });
  appState("inactive");
  expect(jest.getTimerCount()).toBe(0);
  a.rewound();
  await flush();
  status(a, { didJustFinish: true });
  expect(a.seekTo).toHaveBeenCalledTimes(1);
  appState("active");
  await flush();
  feedback.set();
  jest.advanceTimersByTime(1500);
  expect(a.remove).toHaveBeenCalledTimes(1);
  expect(a.play).toHaveBeenCalledTimes(1);
});

test("inactive and background drop chimes; active resets the session and refills the pools", async () => {
  const { appState, audio, feedback, plays, players, preloadFeedback } = load();
  preloadFeedback();
  await flush();
  feedback.set();
  for (const state of ["inactive", "background"] as const) {
    appState(state);
    feedback.set();
    feedback.miss();
    expect(plays("set.wav")).toEqual([1, 0, 0]);
    expect(plays("miss.wav")).toEqual([0, 0, 0]);
  }
  appState("active");
  await flush();
  expect(audio.setAudioModeAsync).toHaveBeenCalledTimes(2);
  expect(audio.setAudioModeAsync).toHaveBeenLastCalledWith({
    interruptionMode: "mixWithOthers",
    playsInSilentMode: false,
  });
  expect(jest.mocked(audio.setIsAudioActiveAsync).mock.calls).toEqual([[true], [true]]);
  expect(players("set.wav")).toHaveLength(4);
  feedback.set();
  feedback.miss();
  expect(plays("set.wav")).toEqual([1, 1, 0, 0]);
  expect(plays("miss.wav")).toEqual([1, 0, 0]);
});
