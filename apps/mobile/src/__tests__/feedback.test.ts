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

test("each sound starts one voice inside the call, and only while sounds are on", () => {
  const { feedback, plays, preloadFeedback, updateSettings } = load();
  preloadFeedback();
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

test("every haptic is called within its feedback call, ahead of the sound, and obeys its setting", () => {
  const { feedback, haptics, players, preloadFeedback, updateSettings } = load();
  preloadFeedback();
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

test("a burst past eight voices drops the chime", () => {
  const { feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
  for (let i = 0; i < 10; i++) feedback.set();
  expect(players("set.wav")).toHaveLength(8);
  expect(plays("set.wav")).toEqual(Array(8).fill(1));
});

test("leaving the app discards the chime it cuts off, and coming back refills the pool", () => {
  const { appState, feedback, players, plays, preloadFeedback } = load();
  preloadFeedback();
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
