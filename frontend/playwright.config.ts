import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:5194"

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5194 --strictPort",
    url: baseURL,
    env: { VITE_API_URL: "/api" },
  },
})
