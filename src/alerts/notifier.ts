import type { ScanResult, ScoredExtension } from "../shared/types";
import { loadPreferences } from "../storage/store";
import {
  isAccessFinding,
  isBlocklisted,
  riskOrdinal,
} from "../scoring/classification";
import type { ChangeAlert } from "../history/history";

/**
 * Create a notification, logging failures instead of leaving the promise
 * rejection unhandled (Debt Map B-5).
 */
function createNotification(
  id: string,
  options: chrome.notifications.NotificationOptions
): void {
  void chrome.notifications.create(id, options).catch((error) => {
    console.error("[ExtScanner] Failed to create notification:", error);
  });
}

export async function updateBadge(
  summary: ScanResult["summary"]
): Promise<void> {
  if (summary.red > 0) {
    await chrome.action.setBadgeBackgroundColor({ color: "#DC2626" });
    await chrome.action.setBadgeText({ text: String(summary.red) });
  } else if (summary.yellow > 0) {
    await chrome.action.setBadgeBackgroundColor({ color: "#D97706" });
    await chrome.action.setBadgeText({ text: String(summary.yellow) });
  } else {
    await chrome.action.setBadgeBackgroundColor({ color: "#16A34A" });
    await chrome.action.setBadgeText({ text: "OK" });
  }
}

/**
 * Notify about threats that are new or worse than in the previous scan.
 * Returns the ids of the extensions the user was notified about.
 */
export async function notifyNewThreats(
  previous: ScanResult | null,
  current: ScanResult
): Promise<Set<string>> {
  const prefs = await loadPreferences();
  if (!previous) {
    return prefs.notifyOnNewRedExtension
      ? notifyInitialMalware(current)
      : new Set();
  }

  const notified = new Set<string>();
  const previousById = new Map(previous.extensions.map((e) => [e.id, e]));

  for (const ext of current.extensions) {
    // Only red (or yellow, if the user opted in) extensions are notifiable.
    const isThreat =
      (ext.riskLevel === "red" && prefs.notifyOnNewRedExtension) ||
      (ext.riskLevel === "yellow" && prefs.notifyOnNewYellowExtension);
    if (!isThreat) continue;

    const prev = previousById.get(ext.id);
    const firstSeen = prev === undefined;
    const nowBlocklisted = isBlocklisted(ext);
    const newlyBlocklisted =
      nowBlocklisted && !(prev !== undefined && isBlocklisted(prev));
    const malwareReenabled =
      nowBlocklisted && ext.enabled && prev !== undefined && !prev.enabled;

    // Notify on first sight, when the risk LEVEL worsened, or when the
    // extension just landed on the blocklist. The blocklist transition is a
    // distinct escalation signal because an already-red extension that becomes
    // KNOWN MALWARE does not change risk level, yet is materially worse and
    // must never be hidden (Debt Map Q2/A-7). Unchanged threats are not
    // re-notified every scan (fatigue fix).
    const worsened =
      firstSeen ||
      riskOrdinal(ext.riskLevel) > riskOrdinal(prev.riskLevel) ||
      newlyBlocklisted ||
      malwareReenabled;
    if (!worsened) continue;

    // Known-malware always notifies, bypassing any dismiss/allowlist entry —
    // the suppression controls can never hide a blocklisted extension (Q2).
    if (!nowBlocklisted) {
      // Otherwise, dismiss/allowlist suppress only the FIRST-seen alert; an
      // escalation of a suppressed extension still notifies (its state changed).
      const suppressed =
        prefs.dismissedExtensionIds.includes(ext.id) ||
        prefs.customAllowlist.includes(ext.id);
      if (firstSeen && suppressed) continue;
    }

    const kind: ThreatKind = newlyBlocklisted
      ? "blocklisted"
      : firstSeen
        ? "first-seen"
        : malwareReenabled
          ? "malware-reenabled"
          : "escalation";
    notifyThreat(ext, kind);
    notified.add(ext.id);
  }
  return notified;
}

/**
 * On the first scan everything is new, so only known malware is worth an alert:
 * it was there before we were. Several at once share a single notification.
 */
function notifyInitialMalware(current: ScanResult): Set<string> {
  const malware = current.extensions.filter(isBlocklisted);
  if (malware.length === 1) {
    notifyThreat(malware[0]!, "blocklisted");
  } else if (malware.length > 1) {
    createNotification("blocklist-initial", {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: "Known Malware Found",
      message: `${malware.length} installed extensions are on the known-malware blocklist. Click to review and disable them.`,
      priority: 2,
    });
  }
  return new Set(malware.map((ext) => ext.id));
}

/**
 * Notify about suspicious changes to installed extensions. Like a risk
 * escalation, a change is reported even for allowlisted or dismissed
 * extensions: what the user approved is no longer what is installed.
 */
export async function notifyChanges(alerts: ChangeAlert[]): Promise<void> {
  if (alerts.length === 0) return;
  const prefs = await loadPreferences();
  if (!prefs.notifyOnExtensionChange) return;

  for (const { extensionId, extensionName, reasons } of alerts) {
    createNotification(`change-${extensionId}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: "Installed Extension Changed",
      message: `"${extensionName}" ${reasons.join("; ")}. Click to review.`,
      priority: 1,
    });
  }
}

type ThreatKind =
  | "first-seen"
  | "escalation"
  | "blocklisted"
  | "malware-reenabled";

/** The strongest reason to suspect the extension, in the rule's own words. */
function topEvidence(ext: ScoredExtension): string {
  const [top] = ext.ruleResults
    .filter((r) => !isAccessFinding(r))
    .sort((a, b) => b.score - a.score);
  return top?.description ?? "see the full report";
}

function notifyThreat(
  ext: ScoredExtension,
  kind: ThreatKind
): void {
  const iconUrl = chrome.runtime.getURL("icons/icon-128.png");

  if (kind === "blocklisted") {
    createNotification(`blocklist-${ext.id}`, {
      type: "basic",
      iconUrl,
      title: "Known Malware Confirmed",
      message: `"${ext.name}" is on the known-malware blocklist. Click to review and see what to do.`,
      priority: 2,
    });
    return;
  }

  if (kind === "malware-reenabled") {
    createNotification(`blocklist-${ext.id}`, {
      type: "basic",
      iconUrl,
      title: "Known Malware Re-enabled",
      message: `"${ext.name}" is on the known-malware blocklist and has been turned back on. Click to review.`,
      priority: 2,
    });
    return;
  }

  const firstSeen = kind === "first-seen";

  if (ext.riskLevel === "red") {
    createNotification(
      firstSeen ? `threat-${ext.id}` : `escalation-${ext.id}`,
      {
        type: "basic",
        iconUrl,
        title: firstSeen
          ? "High-Risk Extension Detected"
          : "Extension Risk Increased",
        message: firstSeen
          ? `"${ext.name}" has been rated as high risk: ${topEvidence(ext)}. Click to review.`
          : `"${ext.name}" rose to high risk: ${topEvidence(ext)}. Click to review.`,
        priority: 2,
      }
    );
  } else {
    createNotification(
      firstSeen ? `warning-${ext.id}` : `escalation-${ext.id}`,
      {
        type: "basic",
        iconUrl,
        title: firstSeen
          ? "Suspicious Extension Detected"
          : "Extension Risk Increased",
        message: firstSeen
          ? `"${ext.name}" has been rated as medium risk: ${topEvidence(ext)}.`
          : `"${ext.name}" rose to medium risk: ${topEvidence(ext)}.`,
        priority: 1,
      }
    );
  }
}
