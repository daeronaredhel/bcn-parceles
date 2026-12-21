import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const buildDate = new Date().toLocaleDateString("ca", { day: "numeric", month: "long", year: "numeric" });

export default defineConfig({
  // Rutes relatives: l'app funciona igual publicada a l'arrel o dins d'una carpeta.
  base: "./",
  define: {
    __BUILD_DATE__: JSON.stringify(buildDate),
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2500,
  },
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icons/*.png"],
      manifest: {
        name: "Parcel·les BCN",
        short_name: "Parcel·les",
        description: "Mapa personal de parcel·les de Barcelona amb fitxes, etiquetes i fotos. Funciona sense connexió.",
        lang: "ca",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#eeece6",
        theme_color: "#1f2937",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      injectManifest: {
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,webmanifest}", "fonts/**/*.pbf", "sprites/*.json"],
        globIgnores: ["data/**"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
});
