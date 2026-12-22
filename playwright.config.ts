import { defineConfig, devices } from "@playwright/test";

const proxy = process.env.E2E_PROXY;
export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  retries: 1,
  workers: 2,
  reporter: process.env.E2E_REPORT ? [["list"], ["json", { outputFile: process.env.E2E_REPORT }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4173", ...(proxy ? { proxy: { server: proxy, bypass: "127.0.0.1,localhost" } } : {}) },
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort", url: "http://127.0.0.1:4173", reuseExistingServer: false },
});
