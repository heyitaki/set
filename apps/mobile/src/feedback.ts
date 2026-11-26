import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import missSound from "../assets/sounds/miss.wav";
import setSound from "../assets/sounds/set.wav";
import { getSettings } from "./settings";

const SOUNDS = { miss: missSound, set: setSound };
const players: Partial<Record<keyof typeof SOUNDS, AudioPlayer>> = {};

export function preloadFeedback(): void {
  players.miss ??= createAudioPlayer(SOUNDS.miss);
  players.set ??= createAudioPlayer(SOUNDS.set);
}

function play(name: keyof typeof SOUNDS): void {
  if (!getSettings().sounds) return;
  const p = (players[name] ??= createAudioPlayer(SOUNDS[name]));
  void p.seekTo(0);
  p.play();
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
