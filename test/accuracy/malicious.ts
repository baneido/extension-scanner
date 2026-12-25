import type { ScanContext } from "../../src/scoring/types";
import type { ExtensionChange } from "../../src/shared/types";

/**
 * Attack patterns seen in the wild, modeled as what chrome.management would
 * report. None is on the blocklist here: that would catch them trivially, and
 * what matters is the time before a listing.
 */
export interface MaliciousCase {
  name: string;
  ext: Partial<chrome.management.ExtensionInfo>;
  context?: ScanContext;
  // Why metadata alone cannot catch it. Such cases are counted as misses.
  knownMiss?: string;
}

function update(over: Partial<ExtensionChange>): ScanContext["recentChanges"] {
  return [
    {
      at: 0,
      fromVersion: "1.0.0",
      toVersion: "1.0.1",
      addedPermissions: [],
      removedPermissions: [],
      addedHosts: [],
      removedHosts: [],
      gainedAllSites: false,
      ...over,
    },
  ];
}

export const MALICIOUS_CASES: MaliciousCase[] = [
  {
    name: "wallet phishing under MetaMask's name, from the store",
    ext: { name: "ETH-MetaMask App", permissions: ["storage"] },
  },
  {
    name: "clone of a known extension with a tagline",
    ext: { name: "Dark Theme - Dark Reader for Chrome" },
    context: { allSitesAccess: true },
  },
  {
    name: "wallet phishing with Cyrillic lookalike letters",
    ext: { name: "меTамаSк Dashboard" },
  },
  {
    name: "info-stealer sideloaded by desktop malware",
    ext: {
      name: "Google Drive Offline",
      installType: "sideload",
      permissions: ["cookies", "tabs", "scripting", "webRequest"],
      hostPermissions: ["<all_urls>"],
    },
    context: { allSitesAccess: true },
  },
  {
    name: "bought extension whose update adds cookies and all sites",
    ext: {
      name: "Volume Booster",
      permissions: ["storage", "cookies"],
      hostPermissions: ["<all_urls>"],
    },
    context: {
      allSitesAccess: true,
      recentChanges: update({
        addedPermissions: ["cookies"],
        addedHosts: ["<all_urls>"],
        gainedAllSites: true,
      }),
    },
  },
  {
    name: "update that adds a content script on every site",
    ext: { name: "Screenshot Helper", permissions: ["activeTab"] },
    context: {
      allSitesAccess: true,
      recentChanges: update({ gainedAllSites: true }),
    },
  },
  {
    name: "extension moved to an attacker's update server",
    ext: { name: "PDF Tools", updateUrl: "https://updates.example/crx" },
    context: {
      recentChanges: update({
        updateUrlFrom: "https://clients2.google.com/service/update2/crx",
        updateUrlTo: "https://updates.example/crx",
      }),
    },
  },
  {
    name: "hijacked developer account, same permissions as before",
    ext: {
      name: "Data Guard",
      permissions: ["cookies", "storage", "tabs", "webRequest"],
      hostPermissions: ["<all_urls>"],
    },
    context: { allSitesAccess: true, recentChanges: update({}) },
    knownMiss: "only the code changed",
  },
  {
    name: "free VPN that proxies and logs all traffic",
    ext: { name: "Fast Free VPN", permissions: ["proxy", "storage"] },
    context: { allSitesAccess: true },
  },
  {
    name: "the same VPN without \"free\" in its name",
    ext: { name: "Turbo VPN Proxy", permissions: ["proxy", "storage"] },
    context: { allSitesAccess: true },
    knownMiss: "same access as an honest VPN",
  },
  {
    name: "search hijacker overriding the search engine",
    ext: { name: "Safe Game Search" },
    knownMiss: "chrome.management does not report the override",
  },
];
