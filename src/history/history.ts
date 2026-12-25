import type {
  ExtensionChange,
  ExtensionHistory,
  ExtensionHistoryMap,
  ExtensionSnapshot,
  ScanResult,
  ScoredExtension,
} from "../shared/types";
import {
  MAX_CHANGES_PER_EXTENSION,
  UNINSTALLED_HISTORY_TTL_MS,
} from "../shared/constants";

/** A change worth interrupting the user for. */
export interface ChangeAlert {
  extension: ScoredExtension;
  reasons: string[];
}

/**
 * Fold a scan into the per-extension history and return the changes to alert
 * on. Pure: the caller persists the returned history.
 *
 * `previousScan` seeds the history the first time this runs after an upgrade,
 * so an update that landed around that moment is still noticed.
 */
export function updateHistory(
  history: ExtensionHistoryMap,
  previousScan: ScanResult | null,
  scan: ScanResult,
  uiLanguage: string
): { history: ExtensionHistoryMap; alerts: ChangeAlert[] } {
  const next: ExtensionHistoryMap = {};
  const alerts: ChangeAlert[] = [];
  const now = scan.scannedAt;

  // Keep records of uninstalled extensions for a while: a reinstall should
  // still be compared with what was there before.
  for (const [id, record] of Object.entries(history)) {
    if (now - record.lastSeenAt <= UNINSTALLED_HISTORY_TTL_MS) {
      next[id] = record;
    }
  }

  for (const ext of scan.extensions) {
    const record = next[ext.id] ?? seedFrom(previousScan, ext.id);
    const snapshot = takeSnapshot(ext, uiLanguage);
    if (!record) {
      next[ext.id] = {
        firstSeenAt: now,
        lastSeenAt: now,
        snapshot,
        changes: [],
      };
      continue;
    }

    // Unknown access is not evidence of a change; carry the last known value.
    snapshot.allSitesAccess ??= record.snapshot.allSitesAccess;

    const change = diffSnapshots(record.snapshot, snapshot, now);
    next[ext.id] = {
      firstSeenAt: record.firstSeenAt,
      lastSeenAt: now,
      snapshot,
      changes: change
        ? [...record.changes, change].slice(-MAX_CHANGES_PER_EXTENSION)
        : record.changes,
    };
    if (change) {
      const reasons = alertReasons(change);
      if (reasons.length > 0) alerts.push({ extension: ext, reasons });
    }
  }

  return { history: next, alerts };
}

function seedFrom(
  scan: ScanResult | null,
  id: string
): ExtensionHistory | undefined {
  const ext = scan?.extensions.find((e) => e.id === id);
  if (!scan || !ext) return undefined;
  return {
    firstSeenAt: scan.scannedAt,
    lastSeenAt: scan.scannedAt,
    snapshot: takeSnapshot(ext, null),
    changes: [],
  };
}

function takeSnapshot(
  ext: ScoredExtension,
  uiLanguage: string | null
): ExtensionSnapshot {
  return {
    version: ext.version,
    name: ext.name,
    uiLanguage,
    updateUrl: ext.updateUrl,
    permissions: ext.permissions,
    hostPermissions: ext.hostPermissions,
    allSitesAccess: ext.allSitesAccess,
  };
}

function without(items: string[], excluded: string[]): string[] {
  const set = new Set(excluded);
  return items.filter((item) => !set.has(item));
}

/** What changed between two snapshots, or null when nothing did. */
export function diffSnapshots(
  before: ExtensionSnapshot,
  after: ExtensionSnapshot,
  at: number
): ExtensionChange | null {
  const change: ExtensionChange = {
    at,
    fromVersion: before.version,
    toVersion: after.version,
    addedPermissions: without(after.permissions, before.permissions),
    removedPermissions: without(before.permissions, after.permissions),
    addedHosts: without(after.hostPermissions, before.hostPermissions),
    removedHosts: without(before.hostPermissions, after.hostPermissions),
    gainedAllSites:
      before.allSitesAccess === false && after.allSitesAccess === true,
  };
  // Names are localized, so they also change when the browser language does.
  if (before.name !== after.name && before.uiLanguage === after.uiLanguage) {
    change.renamedFrom = before.name;
    change.renamedTo = after.name;
  }
  if (before.updateUrl !== after.updateUrl) {
    change.updateUrlFrom = before.updateUrl ?? "(none)";
    change.updateUrlTo = after.updateUrl ?? "(none)";
  }

  const changed =
    change.fromVersion !== change.toVersion ||
    change.addedPermissions.length > 0 ||
    change.removedPermissions.length > 0 ||
    change.addedHosts.length > 0 ||
    change.removedHosts.length > 0 ||
    change.gainedAllSites ||
    change.renamedTo !== undefined ||
    change.updateUrlTo !== undefined;
  return changed ? change : null;
}

/**
 * Why a change deserves a notification; empty when it only belongs in the
 * history. Plain version bumps are routine and would train users to ignore us.
 */
export function alertReasons(change: ExtensionChange): string[] {
  const reasons: string[] = [];
  // Access gained without a version change is an optional permission the user
  // just granted in Chrome's own prompt, not something an update slipped in.
  if (change.fromVersion !== change.toVersion) {
    if (change.gainedAllSites) {
      reasons.push("can now read and change data on all websites");
    } else if (change.addedHosts.length > 0) {
      reasons.push(`can now access ${summarize(change.addedHosts)}`);
    }
    if (change.addedPermissions.length > 0) {
      reasons.push(`gained permissions: ${summarize(change.addedPermissions)}`);
    }
  }
  if (change.updateUrlTo !== undefined) {
    reasons.push("now gets updates from a different source");
  }
  if (change.renamedFrom !== undefined) {
    reasons.push(`was renamed from "${change.renamedFrom}"`);
  }
  return reasons;
}

function summarize(items: string[]): string {
  const shown = items.slice(0, 3).join(", ");
  return items.length > 3 ? `${shown} and ${items.length - 3} more` : shown;
}
