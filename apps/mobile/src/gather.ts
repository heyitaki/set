import { startTransition, useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";

/**
 * The fingers of a three-card tap land a few frames apart. Drawn the moment it is touched, each
 * card would show its ring ahead of the next. A tap that leaves the claim open is drawn this long
 * after the last finger instead, so a finger that follows inside the wait shares its frame. Every
 * ring that is not a claim's last pays the wait, so keep it short. React Native runs a timer on
 * the first frame tick at or after its delay, so the real wait is up to a frame longer.
 */
export const GATHER_MS = 40;

/**
 * Draws taps whose game state is already final: at once for the tap that closes the claim, together
 * with any tap still waiting, else `GATHER_MS` after the last open tap. Until then the board keeps
 * the selection it had before the wait. Feedback is the tap handler's own and never waits.
 */
export function useGather(rerender: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef<number[]>(undefined);
  // A screen reader activates one card at a time and reads its state back, so nothing waits.
  // ponytail: read once at mount; listen for screenReaderChanged if a mid-game switch matters.
  const reader = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      reader.current = on;
    });
    // Effects can be torn down while the hook lives on (Fast Refresh). No draw follows, so nothing
    // may stay held.
    return () => {
      clearTimeout(timer.current);
      held.current = undefined;
    };
  }, []);
  const draw = () => {
    held.current = undefined;
    // A transition, so a tap drawn in its own handler renders behind its haptic task: a synchronous
    // render would run ahead of it (see feedback.ts).
    startTransition(rerender);
  };
  return {
    /** The selection to draw: a clock tick or a server message can render while a tap waits. */
    drawn: (selected: number[]) => held.current ?? selected,
    /** `before` is the selection the tap changed. */
    tapped(before: number[], closes: boolean) {
      clearTimeout(timer.current);
      if (closes || reader.current) return draw();
      held.current ??= before;
      timer.current = setTimeout(draw, GATHER_MS);
    },
  };
}
