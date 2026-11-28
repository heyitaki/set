import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import * as Haptics from "expo-haptics";
import missSound from "../assets/sounds/miss.wav";
import setSound from "../assets/sounds/set.wav";
import { getSettings } from "./settings";

const SOUNDS = { miss: missSound, set: setSound };
type Sound = keyof typeof SOUNDS;
/** A set chime is 0.55 s and takes are 0.4 s apart at the fastest, so two voices overlap at most. */
const VOICES = 3;
type Voice = { player: AudioPlayer; ready: boolean; startedAt: number };
const voices: Partial<Record<Sound, Voice[]>> = {};
let audioMode: Promise<void> | undefined;

function pool(name: Sound): Voice[] {
  return (voices[name] ??= Array.from({ length: VOICES }, () => {
    // Keeping the session active skips its reactivation before every chime.
    const voice = {
      player: createAudioPlayer(SOUNDS[name], { keepAudioSessionActive: true }),
      ready: true,
      startedAt: 0,
    };
    // Rewind as soon as a chime ends, so the next play() starts it synchronously instead of
    // waiting on a seek promise, whose callback queues behind the board's render on the JS thread.
    voice.player.addListener("playbackStatusUpdate", (s) => {
      if (s.didJustFinish)
        voice.player.seekTo(0).then(
          () => (voice.ready = true),
          () => {},
        );
    });
    return voice;
  }));
}

/** Sets the audio session and loads every voice before the first claim needs one. */
export function preloadFeedback(): void {
  // iOS's default session is solo-ambient, which stops the user's music when a chime starts.
  // Ambient mixes with it, never ducks it, and stays quiet under the silent switch.
  audioMode ??= setAudioModeAsync({
    interruptionMode: "mixWithOthers",
    playsInSilentMode: false,
  }).catch(() => {});
  pool("miss");
  pool("set");
}

function play(name: Sound): void {
  if (!getSettings().sounds) return;
  const all = pool(name);
  const ready = all.find((v) => v.ready);
  const voice = ready ?? all.reduce((a, b) => (a.startedAt < b.startedAt ? a : b));
  voice.ready = false;
  voice.startedAt = performance.now();
  if (ready) {
    voice.player.play();
    return;
  }
  // Every voice is mid-chime, or was cut off by backgrounding and never finished: restart the
  // oldest, on the slow path, since it must rewind first.
  voice.player.pause();
  voice.player.seekTo(0).then(
    () => getSettings().sounds && voice.player.play(),
    () => {},
  );
}

/**
 * Haptics and sounds per req 37, each behind its own setting. Every call is synchronous up to the
 * native module, so call these in the touch handler before any state update or render.
 */
export const feedback = {
  /** A wrong claim; never for `too_slow`. */
  miss(): void {
    if (getSettings().haptics)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    play("miss");
  },
  /**
   * A heavy impact on top of the success pattern's double pulse: strong and distinct from the
   * light card tap, and fired at once by the system, with no JS timers to wait out a render.
   */
  set(): void {
    if (getSettings().haptics) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    play("set");
  },
  tap(): void {
    if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
};
