import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Admin panel: a static site (admin.trazagro.com) that talks to the API at VITE_API_URL.
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true },
  // No source maps in the published panel: it is internal, nobody needs to read its code from the browser.
  build: { sourcemap: false, outDir: "dist" },
});
