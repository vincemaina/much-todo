import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import wasm from "vite-plugin-wasm";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Automerge ships its CRDT engine as WebAssembly; this plugin lets Vite
    // bundle and load the .wasm module.
    wasm(),
    VitePWA({
      registerType: "autoUpdate",
      // Precache the app shell + the Automerge wasm so the app is fully
      // functional offline on second load.
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,wasm,woff2}"],
        // The wasm chunk can exceed the default 2 MiB precache limit.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
      manifest: {
        name: "Nest — todo",
        short_name: "Nest",
        description: "A minimal, offline-first, infinitely-nestable todo list.",
        theme_color: "#111111",
        background_color: "#ffffff",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  // Automerge's wasm needs to be excluded from dep pre-bundling.
  optimizeDeps: {
    exclude: ["@automerge/automerge"],
  },
});
