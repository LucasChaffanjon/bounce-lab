import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const edge = existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe");
const baseURL = "http://127.0.0.1:5187";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "node_modules/.cache/bounce-lab/playwright",
  use: { baseURL, channel: edge ? "msedge" : "chromium" },
  webServer: {
    command: "npm run dev -- --port 5187 --strictPort",
    url: baseURL,
  },
});
