import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_EDITION__: JSON.stringify("stable"),
    __APP_NAME__: JSON.stringify("TapTap Maker Plus"),
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787"
    }
  }
});
