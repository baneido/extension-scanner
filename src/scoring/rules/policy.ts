import type { ScoringRule } from "../types";
import type { RuleResult } from "../../shared/types";

/** What the administrator of a managed browser says about the extension. */
export const policyRule: ScoringRule = {
  id: "policy",
  category: "policy",

  evaluate(_ext, context): RuleResult[] {
    if (context?.orgStance === "blocked") {
      return [
        {
          ruleId: "policy-blocked",
          category: "policy",
          description: "Not allowed by your organization",
          score: 100,
          severity: "critical",
        },
      ];
    }
    if (context?.orgStance === "approved") {
      return [
        {
          ruleId: "policy-approved",
          category: "policy",
          description: "Reviewed and approved by your organization",
          score: 0,
          severity: "info",
        },
      ];
    }
    return [];
  },
};
