import { defineConfig, devices } from "@playwright/test";
const web = { baseURL: "http://127.0.0.1:8081", trace: "retain-on-failure" as const };
export default defineConfig({
  testDir: "e2e", testMatch: "*.spec.ts", fullyParallel: true, workers: process.env.CI ? 2 : 5, timeout: 40_000, expect: { timeout: 8_000 }, reporter: "line", use: web,
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"], colorScheme: "dark" } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, grep: /@core/ },
    { name: "webkit", use: { ...devices["iPhone 15"] }, grep: /@core/ },
  ],
  webServer: [
    { command: "bash e2e/v1-server.sh", url: "http://127.0.0.1:8010/health", reuseExistingServer: true },
    { command: "bash e2e/v2-server.sh", url: "http://127.0.0.1:8020/health", reuseExistingServer: true },
    { command: "node e2e/serve.mjs", url: "http://127.0.0.1:8081", reuseExistingServer: true },
  ],
});
