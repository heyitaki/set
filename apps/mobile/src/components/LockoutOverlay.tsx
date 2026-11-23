import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

/**
 * Req 12's 3 s lockout: dims the board with a countdown until `until`, a
 * `performance.now()` timestamp. It covers the cards, so it also swallows taps.
 * Remount it (key on `until`) for each new lockout.
 */
export function LockoutOverlay({ until }: { until: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => {
      const t = performance.now();
      setNow(t);
      if (t >= until) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [until]);

  if (now >= until) return null;
  return (
    <View testID="lockout-overlay" style={styles.overlay}>
      <Text accessibilityLiveRegion="polite" style={styles.count}>
        {Math.ceil((until - now) / 1000)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  count: { color: "#fff", fontSize: 64, fontWeight: "700" },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    borderRadius: 12,
    justifyContent: "center",
  },
});
