import { dirname } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { CONTROL_COOKIES, LEADS_DB, MESSENGER_LEADS_DB, MESSENGER_ORIGIN, MESSENGER_PORT, PLACES_API_PORT, POINT_ORIGIN, PORT, POSTHOG_HOST, POSTHOG_KEY } from "./env";

/** The standalone server's environment, but for its port and its database. */
const serverEnv = (port: number, leadsDb: string): Record<string, string> => ({
  PORT: String(port),
  HOSTNAME: "127.0.0.1",
  LEADS_DB_PATH: leadsDb,
  // The standalone server runs as production, which refuses to boot
  // without knowing whose address the rate limit counts; nothing sits
  // in front of it here.
  TRUSTED_PROXY: "xff:1",
  POSTHOG_KEY,
  POSTHOG_HOST,
});

// Run through the flake (`nix run .#test`), which supplies `@playwright/test`
// and the nixpkgs-pinned browsers — the pin is what makes a screenshot render
// identically on every machine of one OS. Baselines are Linux's, where CI
// runs; elsewhere the pixel comparison is skipped rather than failed against
// another OS's font rasteriser. `.github/workflows/visual-baselines.yml`
// produces them — see the README. `AQUAFIX_SNAPSHOTS=1` shoots anyway, to look
// at the shots locally; never commit what that writes on a mac.
const linux = process.platform === "linux";
const snapshots = linux || process.env.AQUAFIX_SNAPSHOTS === "1";

export default defineConfig({
  testDir: ".",
  // Baselines beside the spec, one flat directory: tests/e2e/__screenshots__/.
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  ignoreSnapshots: !snapshots,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  outputDir: "../../test-results",
  reporter: process.env.CI
    ? [["github"], ["list"]]
    : [["list"], ["html", { open: "on-failure", outputFolder: "../../playwright-report" }]],

  // A pixel diff above this fraction fails. The allowance absorbs sub-pixel
  // font rasterisation without masking a real layout change.
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
      // The call bar's own shot overrides this.
      stylePath: "./screenshot-section.css",
    },
  },

  use: {
    baseURL: POINT_ORIGIN,
    deviceScaleFactor: 1,
    colorScheme: "light",
    locale: "fr-FR",
    // Every browser starts in the A/B control, so the proxy's random draw
    // never reaches a screenshot; `experiments.spec.ts` leaves it on purpose.
    storageState: { cookies: CONTROL_COOKIES, origins: [] },
  },

  // The design specifies two breakpoints, 1440 and 390. The tablet is the
  // interpolation between them where the layout breaks first (the hero's form
  // once squeezed the headline to a 100px column at 768), so it gets a project
  // of its own — for the sections that change shape there, and nothing else.
  projects: [
    { name: "desktop", testIgnore: ["messenger.spec.ts", "*.stack.spec.ts"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testIgnore: ["messenger.spec.ts", "*.stack.spec.ts"], use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 } } },
    // `lead_channel`'s boards are drawn only for a point with its own
    // WhatsApp: their own server (`webServer` below), at Figma's 390.
    {
      name: "messenger",
      testMatch: "messenger.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, baseURL: MESSENGER_ORIGIN },
    },
    {
      name: "tablet",
      testMatch: "sections.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 900 } },
    },
  ],

  // The artefact that ships, not `next dev`: the standalone server, with the
  // traced files only — a font `/og` needs and the trace missed fails here.
  // `npm run build` first; `nix run .#test` does.
  webServer: [
    // Each server starts on an empty page cache: Next keeps it on disk, in the
    // build it runs from, so the messenger server gets a build of its own.
    {
      command: `rm -rf "${dirname(LEADS_DB)}" .next/standalone/.next/server/route-cache && node .next/standalone/server.js`,
      cwd: "../..",
      url: `http://localhost:${PORT}/health`,
      // Never someone else's server: a dev server has no test key and no
      // throwaway database, and would pass or fail for the wrong reasons.
      reuseExistingServer: false,
      timeout: 60_000,
      env: serverEnv(PORT, LEADS_DB),
    },
    // Up before the server that asks it: a point read while it is down is
    // the baked one, and that page stays cached for ten minutes.
    {
      command: `node --experimental-strip-types --disable-warning=ExperimentalWarning tests/e2e/support/places-api.ts ${PLACES_API_PORT}`,
      cwd: "../..",
      url: `http://127.0.0.1:${PLACES_API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 10_000,
    },
    {
      command: `rm -rf "${dirname(MESSENGER_LEADS_DB)}" .next/messenger && cp -r .next/standalone .next/messenger && rm -rf .next/messenger/.next/server/route-cache && node .next/messenger/server.js`,
      cwd: "../..",
      url: `http://localhost:${MESSENGER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...serverEnv(MESSENGER_PORT, MESSENGER_LEADS_DB), SITES_PANEL_INTERNAL_URL: `http://127.0.0.1:${PLACES_API_PORT}` },
    },
  ],
});
