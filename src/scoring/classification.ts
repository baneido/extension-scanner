import {
  BROAD_ACCESS_SCORE,
  EVIDENCE_THRESHOLDS,
} from "../shared/constants";
import type {
  RiskLevel,
  RuleResult,
  ScoredExtension,
  Verdict,
} from "../shared/types";

// Findings that describe what an extension can do. Everything else counts as
// evidence, so a new rule is heard by default rather than silently ignored.
const ACCESS_CATEGORIES = new Set(["permissions", "host-permissions"]);

export function isAccessFinding(result: RuleResult): boolean {
  return ACCESS_CATEGORIES.has(result.category);
}

export function decideVerdict(
  ruleResults: RuleResult[],
  accessScore: number,
  evidenceScore: number
): Verdict {
  if (hasBlocklistMatch(ruleResults)) return "malware";
  if (ruleResults.some((r) => r.ruleId === "policy-blocked")) return "blocked";
  if (ruleResults.some((r) => r.ruleId === "analysis-malicious")) {
    return "dangerous";
  }
  const broad = accessScore >= BROAD_ACCESS_SCORE;
  if (broad && evidenceScore >= EVIDENCE_THRESHOLDS.DANGEROUS_WITH_BROAD_ACCESS) {
    return "dangerous";
  }
  if (broad && evidenceScore >= EVIDENCE_THRESHOLDS.CAUTION_WITH_BROAD_ACCESS) {
    return "caution";
  }
  if (evidenceScore >= EVIDENCE_THRESHOLDS.REVIEW) return "review";
  return broad ? "powerful" : "ok";
}

const VERDICTS: Record<Verdict, { label: string; riskLevel: RiskLevel }> = {
  malware: { label: "Known malware", riskLevel: "red" },
  blocked: { label: "Blocked by organization", riskLevel: "red" },
  dangerous: { label: "Dangerous", riskLevel: "red" },
  caution: { label: "Caution", riskLevel: "yellow" },
  review: { label: "Review", riskLevel: "yellow" },
  powerful: { label: "Powerful access", riskLevel: "green" },
  ok: { label: "No issues", riskLevel: "green" },
};

export function verdictLabel(verdict: Verdict): string {
  return VERDICTS[verdict].label;
}

export function verdictRiskLevel(verdict: Verdict): RiskLevel {
  return VERDICTS[verdict].riskLevel;
}

const VERDICT_ORDER = Object.keys(VERDICTS) as Verdict[];

/** Sort comparator: worst verdict first, then most evidence, then most access. */
export function compareByRisk(a: ScoredExtension, b: ScoredExtension): number {
  return (
    VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict) ||
    b.evidenceScore - a.evidenceScore ||
    b.accessScore - a.accessScore
  );
}

/** Risk levels as a comparable ordinal (higher = worse). */
export function riskOrdinal(level: RiskLevel): number {
  return level === "red" ? 2 : level === "yellow" ? 1 : 0;
}

function hasBlocklistMatch(ruleResults: RuleResult[]): boolean {
  return ruleResults.some((r) => r.ruleId === "blocklist-match");
}

/**
 * Whether the extension matched the known-malware blocklist. Keyed on the
 * blocklist rule's result id (not a score threshold) so it tracks the actual
 * signal regardless of future scoring changes.
 */
export function isBlocklisted(ext: ScoredExtension): boolean {
  return hasBlocklistMatch(ext.ruleResults);
}

/**
 * Whether the user may dismiss or allowlist the extension. Never for known
 * malware (Debt Map Q2) or what the organization has blocked.
 */
export function isSuppressible(ext: ScoredExtension): boolean {
  return !isBlocklisted(ext) && ext.verdict !== "blocked";
}
