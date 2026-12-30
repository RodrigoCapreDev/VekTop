import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig(({ command }) => {
  const config = { plugins: [tailwindcss()] }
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
