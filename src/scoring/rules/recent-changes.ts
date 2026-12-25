import { gainedAccessInUpdate } from "../../history/history";
import type { ScoringRule } from "../types";
import type { RuleResult } from "../../shared/types";

/**
 * Taking over a trusted extension, by buying it or by phishing its developer,
 * and shipping the payload as an update is a common attack. What changed in a
 * recent update is therefore evidence, whatever the extension did before.
 */
export const recentChangesRule: ScoringRule = {
  id: "recent-changes",
  category: "recent-changes",

  evaluate(_ext, context): RuleResult[] {
    const changes = context?.recentChanges ?? [];
    const results: RuleResult[] = [];

    if (changes.some(gainedAccessInUpdate)) {
      results.push({
        ruleId: "change-gained-access",
        category: "recent-changes",
        description: "A recent update gave this extension more access",
        score: 20,
        severity: "high",
      });
    }
    if (changes.some((change) => change.updateUrlTo !== undefined)) {
      results.push({
        ruleId: "change-update-source",
        category: "recent-changes",
        description: "Recently switched to a different update source",
        score: 20,
        severity: "high",
      });
    }
    if (changes.some((change) => change.renamedTo !== undefined)) {
      results.push({
        ruleId: "change-renamed",
        category: "recent-changes",
        description: "Recently renamed",
        score: 5,
        severity: "low",
      });
    }
    return results;
  },
};
