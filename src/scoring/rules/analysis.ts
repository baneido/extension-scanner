import type { ScoringRule } from "../types";
import type { RuleResult } from "../../shared/types";

/** What a review of the extension's contents concluded (see verdict-feed.ts). */
export const analysisRule: ScoringRule = {
  id: "analysis",
  category: "analysis",

  evaluate(_ext, context): RuleResult[] {
    const verdict = context?.reviewed;
    if (!verdict) return [];
    const malicious = verdict.level === "malicious";
    return [
      {
        ruleId: `analysis-${verdict.level}`,
        category: "analysis",
        description: `Code review: ${verdict.reason}`,
        score: malicious ? 60 : 25,
        severity: malicious ? "critical" : "high",
      },
    ];
  },
};
