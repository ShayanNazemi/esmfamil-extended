import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  base: "./", // works in any folder, such as on GitHub Pages
  plugins: [react()],
  server: {
    host: true, // so phones on the same Wi-Fi can open it
    port: 5200,
    strictPort: true,
    // Phones reach the backend through this one address.
    proxy: {
      "/v1/graphql": {
        target: process.env.API_PROXY ?? "http://localhost:8090",
        ws: true,
      },
    },
  },
})
