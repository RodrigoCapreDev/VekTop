import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig(({ command }) => {
  const config = { plugins: [tailwindcss()] }
  // Pages only serves the SPA. Route both the clinic and platform API to Hetzner.
  if (command === "build" && process.env.CF_PAGES === "1") {
    const origin = (process.env.VITE_API_URL || "https://api.vetline.app").trim().replace(/\/+$/, "")
    const url = new URL(origin)
    if (url.protocol !== "https:" || url.origin !== origin) {
      throw new Error("VITE_API_URL debe ser un origen HTTPS sin ruta, por ejemplo https://api.vetline.app")
    }
    config.define = { "import.meta.env.VITE_API_URL": JSON.stringify(origin) }
  }
  if (command === "serve") {
    const target = process.env.BACKEND_URL || process.env.DOCKER_API_URL
    if (target) {
      config.server = {
        proxy: { "^/api(?:/|[?]|$)": { target } },
        ...(process.env.DOCKER_API_URL && { watch: { usePolling: true } }),
      }
    }
  }
  return config
})
