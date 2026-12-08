import { defineConfig, devices } from "@playwright/test";

/**
 * The specs that need the whole Service-Arb stack (`*.stack.spec.ts`): the
 * conductor's `nix run .#local-stack` serving this checkout with `next dev`,
 * sites_panel and the conductor beside it — not a build of this site's own.
 * `npx playwright test -c tests/e2e/stack.config.ts`, with the origins the
 * stack printed in `SA_CONDUCTOR_ORIGIN` and `AQUAFIX_STACK_PORT`.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "*.stack.spec.ts",
  retries: 0,
  // `next dev` compiles each route on its first request.
  timeout: 180_000,
  outputDir: "../../test-results",
  reporter: [["list"]],
  use: { locale: "fr-FR", actionTimeout: 15_000 },
  projects: [{ name: "stack", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } }],
});
