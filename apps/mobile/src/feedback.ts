import {
  type AudioPlayer,
  createAudioPlayer,
  setAudioModeAsync,
  setIsAudioActiveAsync,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { AppState } from "react-native";
import missSound from "../assets/sounds/miss.wav";
import setSound from "../assets/sounds/set.wav";
import { getSettings } from "./settings";

const SOUNDS = { miss: missSound, set: setSound };
type Sound = keyof typeof SOUNDS;
/** Board takes are 0.4 s apart and the longest chime is 0.55 s; the third voice covers a rewind. */
const PRELOADED = 3;
/** Fast drill answers can outrun the preloaded voices; past this, a chime is dropped. */
const MAX_VOICES = 8;
type Voice = { player: AudioPlayer; ready: boolean };
const voices: Record<Sound, Voice[]> = { miss: [], set: [] };
const NAMES = Object.keys(SOUNDS) as Sound[];
let watchingAppState = false;

function addVoice(name: Sound): Voice {
  // Otherwise expo-audio deactivates the session after each chime and reactivates it for the next.
  const player = createAudioPlayer(SOUNDS[name], { keepAudioSessionActive: true });
  const voice = { player, ready: true };
  // Rewind when a chime ends, not when the next one is wanted: a seek's promise resolves on the JS
  // thread, behind any render in progress. No voice plays until its rewind lands.
  player.addListener("playbackStatusUpdate", (status) => {
    if (!status.didJustFinish) return;
    voice.ready = false;
    player.seekTo(0, 0, 0).then(
      () => {
        voice.ready = true;
      },
      () => {},
    );
  });
  voices[name].push(voice);
  return voice;
}

function fillPools(): void {
  for (const name of NAMES) while (voices[name].length < PRELOADED) addVoice(name);
}

/** Sets the audio session and loads the voices before the first claim needs one. */
export function preloadFeedback(): void {
  // iOS's default session is solo-ambient, which stops the user's music when a chime starts.
  // Ambient mixes with it, never ducks it, and stays quiet under the silent switch. Activating it
  // here spares the first chime; a failure is tried again by the next game.
  setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false })
    .then(() => setIsAudioActiveAsync(true))
    .catch(() => {});
  fillPools();
  if (watchingAppState) return;
  watchingAppState = true;
  // expo-audio pauses a chime for backgrounding, a call or a lost route, and can resume it much
  // later. Nothing resumes a removed player, so a chime cut off by leaving the app never returns.
  AppState.addEventListener("change", (state) => {
    if (state === "active") return fillPools();
    for (const name of NAMES) {
      voices[name] = voices[name].filter(({ player, ready }) => {
        if (!ready) {
          player.pause();
          player.remove();
        }
        return ready;
      });
    }
  });
}

function play(name: Sound): void {
  if (!getSettings().sounds) return;
  const all = voices[name];
  const voice = all.find((v) => v.ready) ?? (all.length < MAX_VOICES ? addVoice(name) : undefined);
  if (!voice) return;
  voice.ready = false;
  voice.player.play();
}

/**
 * Haptics and sounds per req 37, each behind its own setting. A sound starts inside the call.
 * expo-haptics starts each haptic from a later, normal-priority JS task, so a caller in a touch must
 * not render or do other work synchronously: it renders in `startTransition`.
 */
export const feedback = {
  /** A wrong claim; never for `too_slow`. */
  miss(): void {
    if (getSettings().haptics)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    play("miss");
  },
  /**
   * A heavy impact with the success pattern's double pulse, to stand apart from the light card tap.
   * The system times the pulses; JS timers would wait out the board's render.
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
