import {
  FETCH_TIMEOUT_MS,
  REPORT_INTERVAL_MS,
  STORAGE_KEYS,
} from "../shared/constants";
import type { ScanResult } from "../shared/types";
import type { ManagedPolicy } from "./managed-policy";

interface ReportState {
  // Random, so an organization can tell browsers apart without a name.
  clientId: string;
  lastSentAt: number;
  lastContent: string;
}

/**
 * Send the scan to the organization's own server, if its policy names one.
 * Repeats only when something changed or once a day; after a failure, the next
 * scan tries again.
 */
export async function reportScan(
  result: ScanResult,
  policy: ManagedPolicy
): Promise<void> {
  if (!policy.reportUrl) return;
  if (!URL.canParse(policy.reportUrl) || !policy.reportUrl.startsWith("https://")) {
    console.error("[ExtScanner] reportUrl must be an https address");
    return;
  }

  const data = await chrome.storage.local.get(STORAGE_KEYS.REPORT_STATE);
  const state = (data[STORAGE_KEYS.REPORT_STATE] as ReportState | undefined) ?? {
    clientId: crypto.randomUUID(),
    lastSentAt: 0,
    lastContent: "",
  };
  const extensions = result.extensions
    .map((ext) => ({
      id: ext.id,
      name: ext.name,
      version: ext.version,
      enabled: ext.enabled,
      installType: ext.installType,
      verdict: ext.verdict,
      riskLevel: ext.riskLevel,
      findings: ext.ruleResults.map((r) => r.ruleId),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const content = JSON.stringify([policy.reportUrl, policy.reportLabel, extensions]);
  const age = result.scannedAt - state.lastSentAt;
  if (content === state.lastContent && age >= 0 && age < REPORT_INTERVAL_MS) {
    return;
  }

  try {
    const response = await fetch(policy.reportUrl, {
      method: "POST",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        ...(policy.reportToken
          ? { Authorization: `Bearer ${policy.reportToken}` }
          : {}),
      },
      body: JSON.stringify({
        schemaVersion: 1,
        clientId: state.clientId,
        label: policy.reportLabel ?? null,
        scannerVersion: chrome.runtime.getManifest().version,
        scannedAt: new Date(result.scannedAt).toISOString(),
        extensions,
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.lastSentAt = result.scannedAt;
    state.lastContent = content;
  } catch (error) {
    console.error("[ExtScanner] Could not send the scan report:", error);
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.REPORT_STATE]: state });
}
