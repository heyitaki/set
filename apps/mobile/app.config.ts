import type { ExpoConfig } from "expo/config";

// Expo's config loader cannot import TS modules, so these mirror src/config.ts; keep them in sync.
const APP_NAME = "Set";
const BUNDLE_ID = "me.akshath.set";
const DOMAIN = "akshath.me/set";
const FACEBOOK_APP_ID = "1716197673285259";
const FACEBOOK_CLIENT_TOKEN = "9587a72acf11bf45a6a278fca00b9538";
const SCHEME = "set";

// Must match REVERSED_CLIENT_ID in GoogleService-Info.plist.
const GOOGLE_IOS_URL_SCHEME =
  "com.googleusercontent.apps.890373457414-l4unas9jo7cqe6el9r4nbtdo1j7hrdu6";

const config: ExpoConfig = {
  name: APP_NAME,
  slug: "set",
  scheme: SCHEME,
  // OTA bundles target the native fingerprint (hot-updater.config.ts), which hashes this file, so
  // any edit here ships as a new TestFlight build; Xcode export assigns the build number.
  version: "1.1.0",
  icon: "./assets/icon.png",
  orientation: "portrait",
  // Launch in light; JS then applies the appearance setting (src/settings.ts).
  userInterfaceStyle: "light",
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    googleServicesFile: "./GoogleService-Info.plist",
    usesAppleSignIn: true,
    // Only HTTPS and Apple crypto; skips the export-compliance prompt on every upload.
    config: { usesNonExemptEncryption: false },
    // Universal links are claimed per host; the paths they cover come from the AASA file.
    associatedDomains: [`applinks:${DOMAIN.split("/")[0]}`],
    infoPlist: {
      NSCameraUsageDescription: "Scan a friend's QR code to add them.",
      // iPad would otherwise require every orientation for multitasking.
      UIRequiresFullScreen: true,
    },
  },
  plugins: [
    "expo-router",
    "expo-sqlite",
    [
      "expo-audio",
      // Sounds play only in the foreground and Set never records, so skip the plugin's default
      // background-audio mode, microphone prompt, and Android record/playback-service permissions.
      { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false },
    ],
    "expo-localization",
    [
      "expo-camera",
      // QR scanning only: expo-camera also writes the default microphone prompt unless told not to.
      {
        cameraPermission: "Scan a friend's QR code to add them.",
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    "expo-notifications",
    "expo-apple-authentication",
    [
      "expo-build-properties",
      // RN Firebase 27 needs dynamic frameworks; precompiled modules off keeps RNSentry dynamic.
      { ios: { useFrameworks: "dynamic", usePrecompiledModules: false } },
    ],
    "@react-native-firebase/app",
    "@react-native-firebase/auth",
    [
      "@react-native-google-signin/google-signin",
      { iosUrlScheme: GOOGLE_IOS_URL_SCHEME, iosDependencyManager: "spm" },
    ],
    [
      "react-native-fbsdk-next",
      {
        appID: FACEBOOK_APP_ID,
        clientToken: FACEBOOK_CLIENT_TOKEN,
        displayName: APP_NAME,
        scheme: `fb${FACEBOOK_APP_ID}`,
        isAutoInitEnabled: false,
        advertiserIDCollectionEnabled: false,
        autoLogAppEventsEnabled: false,
      },
    ],
    // No Sentry auth token exists, so the debug-symbol upload phase must not run.
    ["@sentry/react-native", { disableAutoUpload: true }],
    "@hot-updater/expo",
  ],
  experiments: { typedRoutes: true },
};

export default config;
