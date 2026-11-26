import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import missSound from "../assets/sounds/miss.wav";
import setSound from "../assets/sounds/set.wav";
import { getSettings } from "./settings";

const SOUNDS = { miss: missSound, set: setSound };
type Voice = { player: AudioPlayer; used: boolean; request: number };
const players: Partial<Record<keyof typeof SOUNDS, Voice[]>> = {};

function pool(name: keyof typeof SOUNDS, size: number): Voice[] {
  const voices = (players[name] ??= []);
  while (voices.length < size) {
    voices.push({ player: createAudioPlayer(SOUNDS[name]), used: false, request: 0 });
  }
  return voices;
}

export function preloadFeedback(): void {
  // Warm the first chime of each kind; first use preloads the spare voices.
  pool("miss", 1);
  pool("set", 1);
}

function play(name: keyof typeof SOUNDS): void {
  if (!getSettings().sounds) return;
  const voices = pool(name, 3);
  const voice = voices.shift()!;
  voices.push(voice);
  const request = ++voice.request;
  const start = () => {
    if (voice.request === request && getSettings().sounds) voice.player.play();
  };
  if (!voice.used) {
    voice.used = true;
    start();
    return;
  }

  // A burst can wrap the pool before a chime ends; never play ahead of its rewind.
  if (voice.player.playing) voice.player.pause();
  void voice.player.seekTo(0).then(start, () => {});
}

/** Haptics and sounds per req 37, each behind its own setting. */
export const feedback = {
  /** A wrong claim; never for `too_slow`. */
  miss(): void {
    if (getSettings().haptics)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    play("miss");
  },
  set(): void {
    play("set");
    if (!getSettings().haptics) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTimeout(() => {
      if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }, 45);
    setTimeout(() => {
      if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    }, 90);
  },
  tap(): void {
    if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
};
