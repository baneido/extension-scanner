export type RiskLevel = "red" | "yellow" | "green";

export interface BlocklistEntry {
  reason: string;
  source: string;
}

export interface BlocklistStatus {
  // Time of the last successful refresh, or null if never refreshed.
  updatedAt: number | null;
  // When the publisher generated the list currently in use, or null if unknown.
  generatedAt: number | null;
  // Entries in the list currently in use (live, cache, or fallback snapshot).
  count: number;
  // Whether the most recent fetch attempt succeeded.
  lastFetchOk: boolean;
  // Time of the most recent fetch attempt (success or failure), or null.
  lastAttemptAt: number | null;
  // Failed fetches since the last success; drives the retry backoff.
  consecutiveFailures: number;
}

export interface RuleResult {
  ruleId: string;
  category: string;
  description: string;
  score: number;
  severity: "critical" | "high" | "medium" | "low" | "info";
}

export interface ScoredExtension {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  installType: string;
  type: string;
  permissions: string[];
  hostPermissions: string[];
  // Whether Chrome says it can read and change data on every site, by any means
  // (see site-access.ts). Absent when undetermined, and on older results.
  allSitesAccess?: boolean;
  homepageUrl?: string;
  updateUrl?: string;
  icons: Array<{ size: number; url: string }>;
  mayDisable: boolean;

  totalScore: number;
  riskLevel: RiskLevel;
  ruleResults: RuleResult[];
  scannedAt: number;
}

export interface ScanResult {
  extensions: ScoredExtension[];
  summary: {
    total: number;
    red: number;
    yellow: number;
    green: number;
  };
  scannedAt: number;
  // Present on results written by this version onward; absent on legacy data.
  schemaVersion?: number;
}

/** The attributes of an extension that are watched for changes. */
export interface ExtensionSnapshot {
  version: string;
  name: string;
  // Browser language the name was read in, or null if not recorded.
  uiLanguage: string | null;
  updateUrl?: string;
  permissions: string[];
  hostPermissions: string[];
  allSitesAccess?: boolean;
}

/** One observed change; the optional pairs are set only when they changed. */
export interface ExtensionChange {
  at: number;
  fromVersion: string;
  toVersion: string;
  addedPermissions: string[];
  removedPermissions: string[];
  addedHosts: string[];
  removedHosts: string[];
  gainedAllSites: boolean;
  renamedFrom?: string;
  renamedTo?: string;
  updateUrlFrom?: string;
  updateUrlTo?: string;
}

export interface ExtensionHistory {
  // First and most recent scans that saw the extension installed.
  firstSeenAt: number;
  lastSeenAt: number;
  snapshot: ExtensionSnapshot;
  // Oldest first.
  changes: ExtensionChange[];
}

export type ExtensionHistoryMap = Record<string, ExtensionHistory>;

export interface UserPreferences {
  // Reserved / not yet wired up: scans use the fixed SCAN_INTERVAL_MINUTES
  // constant, not this field. Kept for storage compatibility and a future
  // user-configurable interval (Debt Map C-7 / Q4). See docs/refactor-followups.md.
  scanIntervalMinutes: number;
  notifyOnNewRedExtension: boolean;
  notifyOnNewYellowExtension: boolean;
  notifyOnExtensionChange: boolean;
  dismissedExtensionIds: string[];
  customAllowlist: string[];
}
