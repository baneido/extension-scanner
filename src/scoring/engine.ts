import { allRules } from "./rules/index";
import type { InspectedExtension, ScanContext, ScoringRule } from "./types";
import { findAllSitesAccess } from "./site-access";
import {
  compareByRisk,
  decideVerdict,
  isAccessFinding,
  verdictRiskLevel,
} from "./classification";
import { RECENT_CHANGE_MS } from "../shared/constants";
import { findVerdict, type VerdictFeed } from "../data/verdict-feed";
import type { ManagedPolicy } from "../policy/managed-policy";
import type {
  ScoredExtension,
  ExtensionHistoryMap,
  ScanResult,
  RuleResult,
} from "../shared/types";

/**
 * Evaluate one rule, isolating failures. A throwing rule (e.g. a future rule
 * added per CLAUDE.md) must not abort the whole scan, which would leave the
 * worker with no saved result and a stale badge (Debt Map A-5). The failure is
 * logged loudly and surfaced as an info finding so an under-scored result is
 * not mistaken for a clean one.
 */
export function safeEvaluate(
  rule: ScoringRule,
  ext: chrome.management.ExtensionInfo,
  context: ScanContext = {}
): RuleResult[] {
  try {
    return rule.evaluate(ext, context);
  } catch (error) {
    console.error(
      `[ExtScanner] Rule "${rule.id}" failed for extension ${ext.id}:`,
      error
    );
    return [
      {
        ruleId: `${rule.id}-error`,
        category: rule.category,
        description: `Rule "${rule.id}" failed to evaluate`,
        score: 0,
        severity: "info",
      },
    ];
  }
}

// An organization's approval covers the extension as it was reviewed. It does
// not cover a later malware listing, or what an update has changed since.
const NOT_COVERED_BY_APPROVAL = new Set([
  "blocklist",
  "recent-changes",
  "policy",
  "analysis",
]);

export function scoreExtension(
  ext: chrome.management.ExtensionInfo,
  context: ScanContext = {}
): ScoredExtension {
  const ruleResults = allRules
    .flatMap((rule) => safeEvaluate(rule, ext, context))
    .filter(
      (result) =>
        context.orgStance !== "approved" ||
        isAccessFinding(result) ||
        NOT_COVERED_BY_APPROVAL.has(result.category)
    );
  const accessScore = sumScores(ruleResults.filter(isAccessFinding));
  const evidenceScore = sumScores(
    ruleResults.filter((r) => !isAccessFinding(r))
  );
  const verdict = decideVerdict(ruleResults, accessScore, evidenceScore);

  return {
    id: ext.id,
    name: ext.name,
    version: ext.version,
    description: ext.description ?? "",
    enabled: ext.enabled,
    installType: ext.installType,
    type: ext.type,
    permissions: ext.permissions ?? [],
    hostPermissions: ext.hostPermissions ?? [],
    allSitesAccess: context.allSitesAccess,
    homepageUrl: ext.homepageUrl,
    updateUrl: ext.updateUrl,
    icons: (ext.icons ?? []).map((icon) => ({
      size: icon.size,
      url: icon.url,
    })),
    mayDisable: ext.mayDisable,
    accessScore,
    evidenceScore,
    verdict,
    riskLevel: verdictRiskLevel(verdict),
    ruleResults,
    scannedAt: Date.now(),
  };
}

function sumScores(results: RuleResult[]): number {
  return results.reduce((sum, r) => sum + r.score, 0);
}

/** Every installed extension except ourselves; themes and apps are skipped. */
export async function inspectInstalled(): Promise<InspectedExtension[]> {
  const extensions = (await chrome.management.getAll()).filter(
    (ext) => ext.type === "extension" && ext.id !== chrome.runtime.id
  );
  const allSitesAccess = await findAllSitesAccess(extensions);
  return extensions.map((info) => ({
    info,
    allSitesAccess: allSitesAccess.get(info.id),
  }));
}

/** Score the inspected extensions, using `history` as it stands after them. */
export function scoreAll(
  extensions: InspectedExtension[],
  history: ExtensionHistoryMap,
  now: number,
  policy: ManagedPolicy = {},
  verdictFeed: VerdictFeed | null = null
): ScanResult {
  const scored = extensions
    .map(({ info, allSitesAccess }) =>
      scoreExtension(info, {
        allSitesAccess,
        recentChanges: (history[info.id]?.changes ?? []).filter(
          (change) => now - change.at <= RECENT_CHANGE_MS
        ),
        reviewed: findVerdict(verdictFeed, info.id, info.version),
        orgStance: orgStance(info.id, policy),
      })
    )
    .sort(compareByRisk);

  return {
    extensions: scored,
    summary: {
      total: scored.length,
      red: scored.filter((e) => e.riskLevel === "red").length,
      yellow: scored.filter((e) => e.riskLevel === "yellow").length,
      green: scored.filter((e) => e.riskLevel === "green").length,
    },
    scannedAt: now,
  };
}

function orgStance(
  id: string,
  policy: ManagedPolicy
): ScanContext["orgStance"] {
  if (policy.blockedExtensionIds?.includes(id)) return "blocked";
  if (policy.approvedExtensionIds?.includes(id)) return "approved";
  return undefined;
}
