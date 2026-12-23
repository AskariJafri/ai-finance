// Runs components as Android does. Browsers forgive mistakes that Android doesn't.
const preset = require("jest-expo/android/jest-preset");
module.exports = {
  ...preset,
  testMatch: ["<rootDir>/native/**/*.test.tsx"],
  moduleNameMapper: { ...preset.moduleNameMapper, "^@/(.*)$": "<rootDir>/src/$1", "^lucide-react-native$": "<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js" },
  transform: {
    ...preset.transform,
    "\\.[jt]sx?$": ["babel-jest", { presets: [require.resolve("expo/internal/babel-preset")], caller: { name: "metro", bundler: "metro", platform: "android" } }],
  },
};
