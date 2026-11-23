import { parseSeed } from "@trios/core";
import { Redirect, useLocalSearchParams } from "expo-router";
import { playHref } from "../../../modes";

/** Dev-only `trios://dev/seed/<seed>`: plays a fixed seed so e2e flows tap known sets. */
export default function DevSeed() {
  const { seed } = useLocalSearchParams<{ seed: string }>();
  const mode = __DEV__ ? parseSeed(seed)?.mode : undefined;
  if (!mode) return <Redirect href="/" />;
  return <Redirect href={`${playHref(mode)}?seed=${encodeURIComponent(seed)}`} />;
}
