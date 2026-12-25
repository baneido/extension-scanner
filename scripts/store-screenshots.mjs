#!/usr/bin/env node
// Take the store screenshots from dist/ with made-up scan results. Needs
// Playwright with Chromium, which is not a dependency of this project.
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const dist = resolve("dist");
const profile = mkdtempSync(join(tmpdir(), "screenshots-"));
const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

const finding = (category, ruleId, description, score, severity) => ({
  category,
  ruleId,
  description,
  score,
  severity,
});
const allSites = finding(
  "host-permissions",
  "host-all-urls",
  "Requests access to all websites",
  30,
  "critical"
);
const extension = (id, name, verdict, riskLevel, ruleResults) => ({
  id: id.repeat(32),
  name,
  version: "2.4.1",
  description: "",
  enabled: true,
  installType: "normal",
  type: "extension",
  permissions: ["storage", "cookies"],
  hostPermissions: ["<all_urls>"],
  icons: [],
  mayDisable: true,
  accessScore: 45,
  evidenceScore: ruleResults
    .filter((r) => r !== allSites)
    .reduce((sum, r) => sum + r.score, 0),
  verdict,
  riskLevel,
  ruleResults,
  scannedAt: now,
});
const extensions = [
  extension("a", "Sample Coupon Finder", "malware", "red", [
    finding("blocklist", "blocklist-match", "Known malicious extension", 100, "critical"),
    allSites,
  ]),
  extension("b", "Sample Volume Booster", "caution", "yellow", [
    finding("recent-changes", "change-gained-access", "A recent update gave this extension more access", 20, "high"),
    allSites,
  ]),
  extension("c", "Sample Password Manager", "powerful", "green", [allSites]),
  extension("d", "Sample Note Taker", "ok", "green", []),
];
const snapshot = { version: "2.4.1", name: "", uiLanguage: "en", permissions: [], hostPermissions: [] };
const change = {
  at: now - 2 * DAY,
  fromVersion: "2.4.0",
  toVersion: "2.4.1",
  addedPermissions: ["cookies"],
  removedPermissions: [],
  addedHosts: [],
  removedHosts: [],
  gainedAllSites: true,
};
const demo = {
  lastScanResult: {
    extensions,
    summary: { total: 4, red: 1, yellow: 1, green: 2 },
    scannedAt: now,
    schemaVersion: 2,
  },
  extensionHistory: Object.fromEntries(
    extensions.map((ext) => [
      ext.id,
      {
        firstSeenAt: now - 90 * DAY,
        lastSeenAt: now,
        snapshot,
        changes: ext.verdict === "caution" ? [change] : [],
      },
    ])
  ),
  threatDetails: {
    byId: {
      [extensions[0].id]: {
        threatTypes: ["session-hijack"],
        confidence: "confirmed",
        notes: "Sends the cookies of signed-in accounts to an unrelated server.",
        discoveredOn: new Date(now - 5 * DAY).toISOString().slice(0, 10),
      },
    },
    lastAttemptAt: now,
    requestedIds: [],
  },
  blocklistStatus: {
    updatedAt: now,
    generatedAt: now - DAY,
    count: 9612,
    lastFetchOk: true,
    lastAttemptAt: now,
    consecutiveFailures: 0,
  },
};

const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
});
try {
  const worker =
    context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  // Let the initial scan finish, so that it does not replace the demo data.
  await worker.evaluate(async () => {
    while (!(await chrome.storage.local.get("lastScanResult")).lastScanResult) {
      await new Promise((done) => setTimeout(done, 200));
    }
  });
  await worker.evaluate((data) => chrome.storage.local.set(data), demo);

  const page = await context.newPage();
  const open = async (path) => {
    await page.goto(new URL(path, worker.url()).href);
    await page.waitForSelector(".ext-card");
  };
  const shoot = (name) =>
    page.screenshot({ path: `store/screenshots/${name}.png` });

  await open("dashboard.html");
  await shoot("1-overview");
  await page.click('.ext-card:has-text("Coupon") .ext-card-header');
  await page.locator(".ext-card.expanded").scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    document.querySelector(".ext-card.expanded").scrollIntoView()
  );
  await page.waitForTimeout(300);
  await shoot("2-what-to-do");
  await open("dashboard.html");
  await page.click('.ext-card:has-text("Volume") .ext-card-header');
  await page.waitForTimeout(300);
  await shoot("3-risky-update");
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
