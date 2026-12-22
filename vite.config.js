import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths work both on GitHub Pages and inside the Capacitor APK.
  base: "./",
  build: { outDir: "dist" }
});
