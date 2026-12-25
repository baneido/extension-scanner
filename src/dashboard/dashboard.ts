import type {
  ExtensionChange,
  ExtensionHistoryMap,
  ScanResult,
  ScoredExtension,
  RiskLevel,
  RuleResult,
  ThreatDetails,
} from "../shared/types";
import {
  sendExtMessage,
  type BlocklistStatusResponse,
} from "../shared/messages";
import {
  compareByRisk,
  isAccessFinding,
  isBlocklisted,
  isSuppressible,
  verdictLabel,
} from "../scoring/classification";
import { loadThreatDetails } from "../data/threat-details";
import { responseSteps } from "../response/guidance";
import {
  applyPolicy,
  loadEffectivePreferences,
  loadManagedPolicy,
  type ManagedPolicy,
} from "../policy/managed-policy";
import { buildRemovalPolicy } from "../policy/chrome-policy";
import { STORAGE_KEYS } from "../shared/constants";
import {
  timeAgo,
  largestIconUrl,
  escapeHtml,
  mustGetElement,
  blocklistProblem,
  formatDate,
} from "../shared/utils";
import {
  loadHistory,
  loadPreferences,
  updatePreferences,
} from "../storage/store";

// --- State ---
let currentResult: ScanResult | null = null;
let currentFilter: "all" | RiskLevel = "all";
let searchQuery = "";
// Suppression state mirrored from preferences for rendering tags/undo.
let dismissedIds = new Set<string>();
let allowlistIds = new Set<string>();
let history: ExtensionHistoryMap = {};
let policy: ManagedPolicy = {};
let threatDetails: Record<string, ThreatDetails | null> = {};
// Cards the user opened, so a re-render does not close them.
const expandedIds = new Set<string>();

async function refreshSuppressionState(): Promise<void> {
  const prefs = await loadEffectivePreferences();
  dismissedIds = new Set(prefs.dismissedExtensionIds);
  allowlistIds = new Set(prefs.customAllowlist);
}

// --- DOM Elements ---
const scanTimeEl = mustGetElement("scan-time");
const countTotal = mustGetElement("count-total");
const countRed = mustGetElement("count-red");
const countYellow = mustGetElement("count-yellow");
const countGreen = mustGetElement("count-green");
const listEl = mustGetElement("extensions-list");
const loadingEl = mustGetElement("loading");
const btnScan = mustGetElement<HTMLButtonElement>("btn-scan");
const searchInput = mustGetElement<HTMLInputElement>("search-input");
const filterBtns = document.querySelectorAll<HTMLButtonElement>(".filter-btn");

const prefNotifyRed = mustGetElement<HTMLInputElement>("pref-notify-red");
const prefNotifyYellow = mustGetElement<HTMLInputElement>("pref-notify-yellow");
const prefNotifyChange =
  mustGetElement<HTMLInputElement>("pref-notify-change");
const blocklistStatusEl = mustGetElement("blocklist-status");
const malwareBannerEl = mustGetElement("malware-banner");
const malwareBannerTextEl = mustGetElement("malware-banner-text");
const btnDisableMalware = mustGetElement<HTMLButtonElement>(
  "btn-disable-malware"
);
const managedNoticeEl = mustGetElement("managed-notice");
const btnExportPolicy =
  mustGetElement<HTMLButtonElement>("btn-export-policy");
const actionErrorEl = mustGetElement("action-error");

async function renderBlocklistStatus(): Promise<void> {
  let status: BlocklistStatusResponse | null = null;
  try {
    status = (await sendExtMessage({
      type: "GET_BLOCKLIST_STATUS",
    })) as BlocklistStatusResponse | null;
  } catch (error) {
    console.error("[ExtScanner] Failed to load blocklist status:", error);
  }
  if (!status) {
    blocklistStatusEl.textContent = "";
    return;
  }
  const problem = blocklistProblem(status, Date.now());
  const published =
    status.generatedAt !== null
      ? ` · published ${formatDate(status.generatedAt)}`
      : "";
  const updated =
    status.updatedAt !== null ? timeAgo(status.updatedAt) : "never";
  blocklistStatusEl.textContent = `Blocklist: ${status.count} entries${published} · checked ${updated}${
    problem ? ` · ⚠ ${problem}` : ""
  }`;
  blocklistStatusEl.classList.toggle("stale", problem !== null);
}

/** Known-malware extensions that are running and that the user can disable. */
function activeMalware(): ScoredExtension[] {
  return (currentResult?.extensions ?? []).filter(
    (ext) => isBlocklisted(ext) && ext.enabled && ext.mayDisable
  );
}

/** What a policy should remove everywhere: no judgment calls, only listings. */
function removalCandidates(): ScoredExtension[] {
  return (currentResult?.extensions ?? []).filter(
    (ext) => !isSuppressible(ext)
  );
}

function renderManagedNotice(): void {
  managedNoticeEl.hidden = Object.keys(policy).length === 0;
  managedNoticeEl.textContent = policy.reportUrl
    ? `Some settings are managed by your organization. It receives the list of your extensions and their verdicts at ${policy.reportUrl}.`
    : "Some settings are managed by your organization.";
}

function showActionError(message: string | null): void {
  actionErrorEl.hidden = message === null;
  actionErrorEl.textContent = message ?? "";
}

// --- Rendering ---
function render(): void {
  const malwareCount = activeMalware().length;
  malwareBannerEl.hidden = malwareCount === 0;
  malwareBannerTextEl.textContent = `${malwareCount} known malware extension(s) still enabled.`;

  btnExportPolicy.disabled = removalCandidates().length === 0;

  if (!currentResult) {
    loadingEl.textContent = "No scan results available";
    return;
  }

  scanTimeEl.textContent = `Last scan: ${timeAgo(currentResult.scannedAt)}`;
  countTotal.textContent = String(currentResult.summary.total);
  countRed.textContent = String(currentResult.summary.red);
  countYellow.textContent = String(currentResult.summary.yellow);
  countGreen.textContent = String(currentResult.summary.green);

  const filtered = currentResult.extensions
    .filter((ext) => {
      if (currentFilter !== "all" && ext.riskLevel !== currentFilter) return false;
      if (searchQuery && !ext.name.toLowerCase().includes(searchQuery.toLowerCase()))
        return false;
      return true;
    })
    .sort(compareByRisk);

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="loading">No matching extensions found</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(renderExtCard).join("");

  // Attach expand handlers
  listEl.querySelectorAll<HTMLElement>(".ext-card-header").forEach((header) => {
    header.addEventListener("click", () => {
      const card = header.parentElement!;
      const extId = card.dataset["extId"]!;
      if (card.classList.toggle("expanded")) expandedIds.add(extId);
      else expandedIds.delete(extId);
    });
  });

  // Attach action handlers
  listEl
    .querySelectorAll<HTMLButtonElement>("[data-action]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const action = btn.dataset["action"];
        const extId = btn.dataset["extId"]!;
        handleAction(action!, extId);
      });
    });
}

function renderExtCard(ext: ScoredExtension): string {
  const iconUrl = largestIconUrl(ext.icons);
  const iconHtml = iconUrl
    ? `<img class="ext-icon" src="${escapeHtml(iconUrl)}" alt="" />`
    : `<div class="ext-icon"></div>`;

  const installLabel = getInstallLabel(ext.installType);
  const blocklisted = isBlocklisted(ext);
  const isAllowlisted = allowlistIds.has(ext.id);
  const isDismissed = dismissedIds.has(ext.id);

  const tags = [
    blocklisted
      ? `<span class="ext-tag blocklisted">Known malware</span>`
      : "",
    isAllowlisted ? `<span class="ext-tag allowlisted">Allowlisted</span>` : "",
    isDismissed ? `<span class="ext-tag dismissed">Dismissed</span>` : "",
  ].join("");

  const evidence = ext.ruleResults.filter((r) => !isAccessFinding(r));
  const access = ext.ruleResults.filter(isAccessFinding);

  const permTags = ext.permissions
    .map((p) => `<span class="perm-tag">${escapeHtml(p)}</span>`)
    .join("");

  const hostTags = ext.hostPermissions
    .map((h) => `<span class="perm-tag">${escapeHtml(h)}</span>`)
    .join("");

  return `
    <div class="ext-card ${ext.riskLevel} ${
      expandedIds.has(ext.id) ? "expanded" : ""
    }" data-ext-id="${escapeHtml(ext.id)}">
      <div class="ext-card-header">
        ${iconHtml}
        <div class="ext-main">
          <div class="ext-name">${escapeHtml(ext.name)}${tags}</div>
          <div class="ext-meta">
            v${escapeHtml(ext.version)} · ${installLabel} ·
            ${ext.permissions.length} permission(s)
            ${!ext.enabled ? " · <strong>Disabled</strong>" : ""}
          </div>
        </div>
        <span class="ext-score-badge ${ext.riskLevel}">
          ${verdictLabel(ext.verdict)}
        </span>
        <span class="ext-chevron">&#9654;</span>
      </div>
      <div class="ext-details">
        ${blocklisted ? renderThreat(ext.id) : ""}
        ${renderFindings("Reasons for suspicion", evidence)}
        ${renderFindings("What it can do", access)}
        ${ext.ruleResults.length === 0 ? `<div class="findings-title">No issues detected</div>` : ""}
        ${
          ext.permissions.length > 0
            ? `
          <div class="findings-title">API Permissions</div>
          <div class="perm-list">${permTags}</div>
        `
            : ""
        }
        ${
          ext.hostPermissions.length > 0
            ? `
          <div class="findings-title">Host Permissions</div>
          <div class="perm-list">${hostTags}</div>
        `
            : ""
        }
        ${renderHistory(ext.id)}
        <div class="ext-actions">
          ${
            !isSuppressible(ext)
              ? `<span class="ext-actions-note">${verdictLabel(ext.verdict)} — cannot be allowlisted or dismissed.</span>`
              : policy.allowUserSuppression === false
                ? ""
                : `
          <button class="btn-action" data-action="${
            isAllowlisted ? "un-allowlist" : "allowlist"
          }" data-ext-id="${escapeHtml(ext.id)}">
            ${isAllowlisted ? "Remove from Allowlist" : "Add to Allowlist"}
          </button>
          <button class="btn-action" data-action="${
            isDismissed ? "un-dismiss" : "dismiss"
          }" data-ext-id="${escapeHtml(ext.id)}">
            ${isDismissed ? "Undo Dismiss" : "Dismiss"}
          </button>`
          }
          ${
            ext.mayDisable && ext.enabled
              ? `<button class="btn-action danger" data-action="disable" data-ext-id="${escapeHtml(
                  ext.id
                )}">
              Disable Extension
            </button>`
              : ""
          }
          ${
            ext.mayDisable
              ? `<button class="btn-action danger" data-action="remove" data-ext-id="${escapeHtml(
                  ext.id
                )}">
              Remove from Chrome
            </button>`
              : `<span class="ext-actions-note">Managed by policy — ask your administrator to remove it.</span>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderFindings(title: string, results: RuleResult[]): string {
  if (results.length === 0) return "";
  const items = [...results]
    .sort((a, b) => b.score - a.score)
    .map(
      (r) => `
    <div class="finding-item">
      <span class="finding-severity ${r.severity}">${r.severity}</span>
      <span class="finding-desc">${escapeHtml(r.description)}</span>
      <span class="finding-score">+${r.score}</span>
    </div>
  `
    )
    .join("");
  return `<div class="findings-title">${title} (${results.length})</div>${items}`;
}

const CONFIDENCE_TEXT: Record<ThreatDetails["confidence"], string> = {
  confirmed: "Confirmed malicious by code analysis",
  reported: "Reported as malicious by security researchers",
  disputed:
    "Reported as malicious; an automated analysis did not find it. Treat it as unsafe",
};

/** What a known-malware extension does and what to do about it. */
function renderThreat(extId: string): string {
  const details = threatDetails[extId];
  const lines = details
    ? [
        escapeHtml(CONFIDENCE_TEXT[details.confidence]) +
          (details.discoveredOn
            ? ` (${escapeHtml(details.discoveredOn)})`
            : ""),
        details.threatTypes.length > 0
          ? `Type: ${escapeHtml(details.threatTypes.join(", "))}`
          : "",
        details.notes ? escapeHtml(details.notes) : "",
        details.articleUrl
          ? `<a href="${escapeHtml(details.articleUrl)}" target="_blank" rel="noopener noreferrer">Read the report</a>`
          : "",
      ].filter((line) => line !== "")
    : ["Listed in the known-malware database."];
  const record = history[extId];
  if (record) {
    lines.push(
      `Installed since at least ${formatDate(record.firstSeenAt)}. Consider what you did in this browser from then on exposed.`
    );
  }
  return `
    <div class="findings-title">Why this is dangerous</div>
    ${lines.map((line) => `<p class="threat-line">${line}</p>`).join("")}
    <div class="findings-title">What to do now</div>
    <ol class="response-steps">
      ${responseSteps(details?.threatTypes ?? [])
        .map((step) => `<li>${escapeHtml(step)}</li>`)
        .join("")}
    </ol>
  `;
}

function renderHistory(extId: string): string {
  const record = history[extId];
  if (!record) return "";
  const items = [...record.changes]
    .reverse()
    .map(
      (change) => `
    <div class="history-item">
      <span class="history-date">${formatDate(change.at)}</span>
      <span>${describeChange(change).map(escapeHtml).join("<br />")}</span>
    </div>
  `
    )
    .join("");
  return `
    <div class="findings-title">History</div>
    ${items}
    <div class="history-item">
      <span class="history-date">${formatDate(record.firstSeenAt)}</span>
      <span>First seen by Extension Scanner</span>
    </div>
  `;
}

function describeChange(change: ExtensionChange): string[] {
  const lines: string[] = [];
  if (change.fromVersion !== change.toVersion) {
    lines.push(`Version ${change.fromVersion} → ${change.toVersion}`);
  }
  if (change.gainedAllSites) lines.push("Gained access to all websites");
  if (change.addedPermissions.length > 0) {
    lines.push(`Added permissions: ${change.addedPermissions.join(", ")}`);
  }
  if (change.removedPermissions.length > 0) {
    lines.push(`Removed permissions: ${change.removedPermissions.join(", ")}`);
  }
  if (change.addedHosts.length > 0) {
    lines.push(`Added site access: ${change.addedHosts.join(", ")}`);
  }
  if (change.removedHosts.length > 0) {
    lines.push(`Removed site access: ${change.removedHosts.join(", ")}`);
  }
  if (change.renamedTo !== undefined) {
    lines.push(`Renamed "${change.renamedFrom}" → "${change.renamedTo}"`);
  }
  if (change.updateUrlTo !== undefined) {
    lines.push(`Update source ${change.updateUrlFrom} → ${change.updateUrlTo}`);
  }
  return lines;
}

function getInstallLabel(installType: string): string {
  switch (installType) {
    case "normal":
      return "Chrome Web Store";
    case "sideload":
      return "Sideloaded";
    case "development":
      return "Developer Mode";
    case "admin":
      return "Admin Policy";
    default:
      return installType;
  }
}

// --- Actions ---
async function handleAction(action: string, extId: string): Promise<void> {
  if (action === "disable") {
    await disableExtensions([extId]);
    return;
  }

  if (action === "remove") {
    showActionError(null);
    try {
      // Chrome always shows its own confirmation dialog here.
      await chrome.management.uninstall(extId);
    } catch (error) {
      // Rejects when the user cancels that dialog, which needs no message.
      console.warn(`[ExtScanner] ${extId} was not removed:`, error);
      return;
    }
    btnScan.click();
    return;
  }

  if (action === "allowlist" || action === "dismiss") {
    // Guardrail: a known-malware extension can never be silenced (Debt Map Q2).
    const ext = currentResult?.extensions.find((e) => e.id === extId);
    if (ext && !isSuppressible(ext)) {
      window.alert(
        "This extension is known malware or blocked by your organization, and cannot be allowlisted or dismissed. Use Disable Extension instead."
      );
      return;
    }
    await updatePreferences((prefs) => {
      const list =
        action === "dismiss"
          ? prefs.dismissedExtensionIds
          : prefs.customAllowlist;
      if (!list.includes(extId)) {
        list.push(extId);
      }
    });
  } else if (action === "un-allowlist" || action === "un-dismiss") {
    await updatePreferences((prefs) => {
      if (action === "un-dismiss") {
        prefs.dismissedExtensionIds = prefs.dismissedExtensionIds.filter(
          (id) => id !== extId
        );
      } else {
        prefs.customAllowlist = prefs.customAllowlist.filter(
          (id) => id !== extId
        );
      }
    });
  } else {
    return;
  }

  // Reflect the change immediately (tags, button labels).
  await refreshSuppressionState();
  render();
}

async function disableExtensions(ids: string[]): Promise<void> {
  showActionError(null);
  // Issued together so that all calls fall within the click's user gesture.
  const outcomes = await Promise.allSettled(
    ids.map((id) => chrome.management.setEnabled(id, false))
  );
  const failed = outcomes.filter((o) => o.status === "rejected");
  if (failed.length > 0) {
    console.error("[ExtScanner] Failed to disable extensions:", failed);
    showActionError(
      `Could not disable ${failed.length} of ${ids.length} extension(s). Disable them from chrome://extensions instead.`
    );
  }
  btnScan.click();
}

// --- Event handlers ---
btnDisableMalware.addEventListener("click", () => {
  void disableExtensions(activeMalware().map((ext) => ext.id));
});

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = (btn.dataset["filter"] as typeof currentFilter) ?? "all";
    render();
  });
});

searchInput.addEventListener("input", () => {
  searchQuery = searchInput.value;
  render();
});

btnScan.addEventListener("click", async () => {
  btnScan.disabled = true;
  btnScan.textContent = "Scanning...";
  try {
    const result = await sendExtMessage({ type: "RUN_SCAN" });
    currentResult = result as ScanResult | null;
    history = await loadHistory();
    threatDetails = await loadThreatDetails();
    render();
    void renderBlocklistStatus();
  } catch (error) {
    console.error("[ExtScanner] Scan failed:", error);
  } finally {
    btnScan.disabled = false;
    btnScan.textContent = "Scan Now";
  }
});

btnExportPolicy.addEventListener("click", () => {
  const json = JSON.stringify(buildRemovalPolicy(removalCandidates()), null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([json], { type: "application/json" })
  );
  link.download = "chrome-extension-policy.json";
  link.click();
  URL.revokeObjectURL(link.href);
});

// Threat details are fetched after the scan result is already on screen.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !(STORAGE_KEYS.THREAT_DETAILS in changes)) return;
  void loadThreatDetails().then((details) => {
    threatDetails = details;
    render();
  });
});

// Preferences
prefNotifyRed.addEventListener("change", () => savePrefs());
prefNotifyYellow.addEventListener("change", () => savePrefs());
prefNotifyChange.addEventListener("change", () => savePrefs());

async function savePrefs(): Promise<void> {
  await updatePreferences((prefs) => {
    // A disabled box shows the organization's value, not the user's.
    if (!prefNotifyRed.disabled) {
      prefs.notifyOnNewRedExtension = prefNotifyRed.checked;
    }
    if (!prefNotifyYellow.disabled) {
      prefs.notifyOnNewYellowExtension = prefNotifyYellow.checked;
    }
    if (!prefNotifyChange.disabled) {
      prefs.notifyOnExtensionChange = prefNotifyChange.checked;
    }
  });
}

async function loadPrefs(): Promise<void> {
  policy = await loadManagedPolicy();
  const prefs = applyPolicy(await loadPreferences(), policy);
  prefNotifyRed.disabled = policy.notifyOnNewRedExtension !== undefined;
  prefNotifyYellow.disabled = policy.notifyOnNewYellowExtension !== undefined;
  prefNotifyChange.disabled = policy.notifyOnExtensionChange !== undefined;
  renderManagedNotice();
  prefNotifyRed.checked = prefs.notifyOnNewRedExtension;
  prefNotifyYellow.checked = prefs.notifyOnNewYellowExtension;
  prefNotifyChange.checked = prefs.notifyOnExtensionChange;
}

// --- Init ---
(async () => {
  try {
    await loadPrefs();
    await refreshSuppressionState();
  } catch (error) {
    console.error("[ExtScanner] Failed to load preferences:", error);
  }
  try {
    const result = await sendExtMessage({ type: "GET_SCAN_RESULT" });
    currentResult = result as ScanResult | null;
  } catch (error) {
    console.error("[ExtScanner] Failed to load scan result:", error);
    currentResult = null;
  }
  try {
    history = await loadHistory();
  } catch (error) {
    console.error("[ExtScanner] Failed to load change history:", error);
  }
  try {
    threatDetails = await loadThreatDetails();
  } catch (error) {
    console.error("[ExtScanner] Failed to load threat details:", error);
  }
  render();
  void renderBlocklistStatus();
})();
