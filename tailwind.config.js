/** @type {import('tailwindcss').Config} */
module.exports = {
  // Prevents NativeWind / react-native-css-interop's <head> MutationObserver from throwing
  // "Cannot manually set color scheme, as dark mode is type 'media'" when Expo Web asyncRoutes
  // injects global.css after JS boot.
  darkMode: "class",
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {},
  },
  plugins: [],
};
