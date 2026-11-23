// Asserts the native build settings the spec requires after every `pod install`:
// dynamic frameworks, precompiled modules off, and RNSentry not downgraded to a static library.
// Usage: node scripts/check-pods.mjs [pod-install-log]  (default apps/mobile/ios/pod-install.log)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ios = fileURLToPath(new URL("../apps/mobile/ios/", import.meta.url));
const logPath = process.argv[2] ?? `${ios}pod-install.log`;
const errors = [];

const props = JSON.parse(readFileSync(`${ios}Podfile.properties.json`, "utf8"));
if (props["ios.useFrameworks"] !== "dynamic") {
  errors.push(`ios.useFrameworks is ${JSON.stringify(props["ios.useFrameworks"])}, want "dynamic"`);
}
if (props.EXPO_USE_PRECOMPILED_MODULES !== "false") {
  errors.push(
    `EXPO_USE_PRECOMPILED_MODULES is ${JSON.stringify(props.EXPO_USE_PRECOMPILED_MODULES)}, want "false"`,
  );
}

// Expo still prints this line for its own core pods; only RNSentry is a failure.
const sentryLines = readFileSync(logPath, "utf8")
  .split("\n")
  .filter((line) => line.includes("Disabling USE_FRAMEWORKS") && line.includes("RNSentry"));
for (const line of sentryLines) errors.push(`RNSentry made static: ${line.trim()}`);

if (errors.length) {
  console.error(`check-pods failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("check-pods: ok");
