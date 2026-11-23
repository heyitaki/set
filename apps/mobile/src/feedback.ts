import { type AudioPlayer, createAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import missSound from "../assets/sounds/miss.wav";
import setSound from "../assets/sounds/set.wav";
import { getSettings } from "./settings";

const SOUNDS = { miss: missSound, set: setSound };
const players: Partial<Record<keyof typeof SOUNDS, AudioPlayer>> = {};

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
    if (getSettings().haptics)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    play("set");
  },
  tap(): void {
    if (getSettings().haptics) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
};
