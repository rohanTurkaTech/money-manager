import { defineConfig } from "cypress";

export default defineConfig({
  e2e: {
    baseUrl: "https://" + "money-manager.verify-staff.info",
    viewportWidth: 1366,
    viewportHeight: 820,
    defaultCommandTimeout: 12000,
    requestTimeout: 15000,
    responseTimeout: 15000,
    video: false,
    screenshotOnRunFailure: true,
    supportFile: "cypress/support/e2e.ts",
  },
});
