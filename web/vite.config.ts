// Builds the public website (landing, privacy and terms pages) into
// web/dist, which the Express server in src/web/server.ts serves.
// Each page is its own HTML entry, so there is no client-side router:
// Express serves /privacy from privacy.html.
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = import.meta.dirname;

export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": resolve(root, "src") },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Express already serves the account-link page images under /assets.
    assetsDir: "static",
    rollupOptions: {
      input: {
        index: resolve(root, "index.html"),
        privacy: resolve(root, "privacy.html"),
        terms: resolve(root, "terms.html"),
      },
    },
  },
  server: {
    // `npm run dev:web` runs on Vite's port; send the bot's own routes to
    // the Express server started by `npm run dev`.
    proxy: {
      "/auth": "http://localhost:3000",
      "/invite": "http://localhost:3000",
      "/assets": "http://localhost:3000",
    },
  },
});
