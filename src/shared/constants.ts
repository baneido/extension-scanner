export const THRESHOLDS = {
  RED: 70,
  YELLOW: 30,
} as const;

export const SCAN_INTERVAL_MINUTES = 60;
export const BLOCKLIST_UPDATE_INTERVAL_MINUTES = 60 * 24; // 24 hours

// Change history kept per extension, and how long to remember an extension
// after it was last seen installed.
export const MAX_CHANGES_PER_EXTENSION = 50;
export const UNINSTALLED_HISTORY_TTL_MS = 180 * 24 * 60 * 60 * 1000;

// Bumped when the persisted ScanResult shape changes incompatibly, so future
// versions can migrate or discard old data deliberately.
export const SCAN_RESULT_SCHEMA_VERSION = 1;

export const STORAGE_KEYS = {
  LAST_SCAN: "lastScanResult",
  PREFERENCES: "userPreferences",
  BLOCKLIST_CACHE: "blocklistCache",
  BLOCKLIST_UPDATED_AT: "blocklistUpdatedAt",
  BLOCKLIST_STATUS: "blocklistStatus",
  EXTENSION_HISTORY: "extensionHistory",
} as const;

// A blocklist not successfully refreshed within this window is shown as stale.
// Well past the 24h update interval so transient outages don't cry wolf, but
// short enough to catch a dead source (Debt Map F-4).
export const BLOCKLIST_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

// The publisher releases daily. A list whose own generation date is older than
// this means the publisher stopped, even though our fetches still succeed.
export const BLOCKLIST_SOURCE_STALE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

// Wait after a failed fetch, doubling per consecutive failure up to the max.
export const BLOCKLIST_RETRY_BASE_MS = 30 * 60 * 1000;
export const BLOCKLIST_RETRY_MAX_MS = 24 * 60 * 60 * 1000;

// Authoritative, actively-maintained successor to the original mallorybowes /
// nicoleahmed chrome-mal-ids list, now curated by The Privacy Commons Institute
// (3000+ Chrome IOCs, daily updates, CC BY 4.0). Served with
// Access-Control-Allow-Origin: * so the worker can fetch it cross-origin
// without host_permissions. See docs/refactor-followups.md (Q1).
//
// This is the ID-only text list: the scan matches on IDs alone, and the JSON
// variant with full metadata is over ten times larger and outgrew the size
// limit, which silently froze every install's blocklist.
export const BLOCKLIST_SOURCE_URL =
  "https://raw.githubusercontent.com/The-Privacy-Commons-Institute/chrome-mal-ids/refs/heads/master/data/current-list.txt";
