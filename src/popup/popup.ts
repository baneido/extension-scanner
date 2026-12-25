import type { ScoredExtension } from "../shared/types";
import {
  sendExtMessage,
  type ScanResultResponse,
  type BlocklistStatusResponse,
} from "../shared/messages";
import {
  isAccessFinding,
  isSuppressible,
  verdictLabel,
} from "../scoring/classification";
import { loadEffectivePreferences } from "../policy/managed-policy";
import {
  timeAgo,
  largestIconUrl,
  escapeHtml,
  mustGetElement,
  blocklistProblem,
} from "../shared/utils";

// Extensions the user has allowlisted are hidden from the popup threat list
// (but known malware can never be hidden — Debt Map Q2).
let allowlist = new Set<string>();

// DOM elements
const scanTimeEl = mustGetElement("scan-time");
const badgeRedEl = mustGetElement("badge-red");
const badgeYellowEl = mustGetElement("badge-yellow");
const badgeGreenEl = mustGetElement("badge-green");
const threatsEl = mustGetElement("threats");
const blocklistStatusEl = mustGetElement("blocklist-status");
const btnScan = mustGetElement<HTMLButtonElement>("btn-scan");
const btnDashboard = mustGetElement<HTMLButtonElement>("btn-dashboard");

/** Show a compact blocklist freshness indicator (Debt Map F-4). */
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
  blocklistStatusEl.title = problem ? `Blocklist: ${problem}` : "";
  blocklistStatusEl.textContent = problem
    ? "⚠ Blocklist stale"
    : `Blocklist: ${status.count}`;
  blocklistStatusEl.classList.toggle("stale", problem !== null);
}

/**
 * Render scan results to the popup UI
 */
function renderScanResult(result: ScanResultResponse): void {
  if (!result) {
    threatsEl.innerHTML = `
      <div class="empty-state" role="status">
        No scan results available. Click "Scan Now" to start.
      </div>
    `;
    return;
  }

  // Update scan time
  scanTimeEl.textContent = timeAgo(result.scannedAt);

  // Update status badges with animation
  updateStatusBadge(badgeRedEl, result.summary.red);
  updateStatusBadge(badgeYellowEl, result.summary.yellow);
  updateStatusBadge(badgeGreenEl, result.summary.green);

  // Render threat list (red and yellow only), hiding allowlisted extensions
  // unless they are known malware (which can never be suppressed).
  const threats = result.extensions.filter(
    (e) =>
      (e.riskLevel === "red" || e.riskLevel === "yellow") &&
      !(allowlist.has(e.id) && isSuppressible(e))
  );

  if (threats.length === 0) {
    threatsEl.innerHTML = `
      <div class="empty-state" role="status">
        <span>No threats found</span>
      </div>
    `;
    return;
  }

  threatsEl.innerHTML = threats.map(renderThreatItem).join("");

  // Add click handlers to threat items for accessibility
  addThreatItemHandlers();
}

/**
 * Update status badge count with smooth transition
 */
function updateStatusBadge(badgeEl: HTMLElement, count: number): void {
  const countEl = badgeEl.querySelector(".status-count");
  if (countEl) {
    const currentCount = parseInt(countEl.textContent || "0");
    if (currentCount !== count) {
      // Animate count change
      countEl.textContent = String(count);
      badgeEl.style.transform = "scale(1.1)";
      setTimeout(() => {
        badgeEl.style.transform = "";
      }, 200);
    }
  }
}

/**
 * Render a single threat item
 */
function renderThreatItem(ext: ScoredExtension): string {
  const iconUrl = largestIconUrl(ext.icons);
  const iconHtml = iconUrl
    ? `<img class="threat-icon" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(ext.name)} icon" />`
    : `<div class="threat-icon"></div>`;

  const label = verdictLabel(ext.verdict);
  const reason = ext.ruleResults
    .filter((r) => !isAccessFinding(r))
    .sort((a, b) => b.score - a.score)[0];

  return `
    <div class="threat-item ${ext.riskLevel}"
         role="button"
         tabindex="0"
         data-extension-id="${escapeHtml(ext.id)}"
         aria-label="${escapeHtml(ext.name)}, ${label}">
      ${iconHtml}
      <div class="threat-info">
        <div class="threat-name">${escapeHtml(ext.name)}</div>
        <div class="threat-score">
          <span class="threat-score-value ${ext.riskLevel}">${label}</span>
          ${reason ? `· ${escapeHtml(reason.description)}` : ""}
        </div>
      </div>
    </div>
  `;
}

/**
 * Add click and keyboard handlers to threat items
 */
function addThreatItemHandlers(): void {
  const threatItems = document.querySelectorAll(".threat-item");
  threatItems.forEach((item) => {
    // Click handler
    item.addEventListener("click", () => {
      sendExtMessage({ type: "OPEN_DASHBOARD" });
    });

    // Keyboard handler (Enter/Space)
    item.addEventListener("keydown", (e) => {
      const event = e as KeyboardEvent;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        sendExtMessage({ type: "OPEN_DASHBOARD" });
      }
    });
  });
}

/**
 * Update button state during scan
 */
function setButtonLoading(loading: boolean): void {
  if (loading) {
    btnScan.disabled = true;
    const btnText = btnScan.querySelector(".btn-text");
    if (btnText) {
      btnText.textContent = "Scanning...";
    }
    btnScan.setAttribute("aria-busy", "true");
  } else {
    btnScan.disabled = false;
    const btnText = btnScan.querySelector(".btn-text");
    if (btnText) {
      btnText.textContent = "Scan Now";
    }
    btnScan.removeAttribute("aria-busy");
  }
}

// === Event Listeners ===

// Load initial scan result
(async () => {
  try {
    const prefs = await loadEffectivePreferences();
    allowlist = new Set(prefs.customAllowlist);
  } catch (error) {
    console.error("[ExtScanner] Failed to load preferences:", error);
  }
  try {
    const result = await sendExtMessage({ type: "GET_SCAN_RESULT" });
    renderScanResult(result as ScanResultResponse);
  } catch (error) {
    console.error("[ExtScanner] Failed to load scan result:", error);
    renderScanResult(null);
  }
  void renderBlocklistStatus();
})();

// Scan Now button
btnScan.addEventListener("click", async () => {
  setButtonLoading(true);
  try {
    const result = await sendExtMessage({ type: "RUN_SCAN" });
    renderScanResult(result as ScanResultResponse);
  } catch (error) {
    console.error("[ExtScanner] Scan failed:", error);
    renderScanResult(null);
  } finally {
    setButtonLoading(false);
  }
});

// Dashboard button
btnDashboard.addEventListener("click", () => {
  sendExtMessage({ type: "OPEN_DASHBOARD" });
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  // Cmd/Ctrl + R to scan
  if ((e.metaKey || e.ctrlKey) && e.key === "r") {
    e.preventDefault();
    btnScan.click();
  }
  // Cmd/Ctrl + D to open dashboard
  if ((e.metaKey || e.ctrlKey) && e.key === "d") {
    e.preventDefault();
    btnDashboard.click();
  }
});
