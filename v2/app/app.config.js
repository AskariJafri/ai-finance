// The name lives here and in v2/api/headroom/config.py only.
const NAME = "Headroom";
module.exports = {
  expo: {
    name: NAME,
    slug: "headroom",
    version: "2.0.0",
    scheme: "headroom",
    orientation: "default",
    userInterfaceStyle: "automatic",
    icon: "./assets/icon.png",
    android: {
      // Not V1's id, so both apps can be installed side by side.
      package: "com.aifinance.headroom",
      adaptiveIcon: { foregroundImage: "./assets/adaptive.png", backgroundColor: "#1E40AF" },
    },
    ios: { bundleIdentifier: "com.aifinance.headroom", supportsTablet: true },
    web: { output: "static", bundler: "metro", favicon: "./assets/favicon.png" },
    plugins: [
      "expo-router", "expo-font", "expo-secure-store", "expo-web-browser", "expo-sharing",
      ["expo-splash-screen", { image: "./assets/icon.png", backgroundColor: "#F3F6FB", imageWidth: 120,
        dark: { image: "./assets/icon.png", backgroundColor: "#0F172A" } }],
    ],
    experiments: { typedRoutes: false },
    extra: { ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}) },
  },
};
