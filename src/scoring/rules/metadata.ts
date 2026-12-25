import { SUSPICIOUS_NAME_PATTERNS } from "../../data/suspicious-patterns";
import type { ScoringRule } from "../types";
import type { RuleResult } from "../../shared/types";

const STORE_UPDATE_HOSTS = ["clients2.google.com", "edge.microsoft.com"];

function isStoreUpdateUrl(url: string): boolean {
  return (
    URL.canParse(url) && STORE_UPDATE_HOSTS.includes(new URL(url).hostname)
  );
}

export const metadataRule: ScoringRule = {
  id: "metadata",
  category: "metadata",

  evaluate(ext): RuleResult[] {
    const results: RuleResult[] = [];

    // Missing homepage URL
    if (!ext.homepageUrl) {
      results.push({
        ruleId: "meta-no-homepage",
        category: "metadata",
        description: "Homepage URL is not set",
        score: 5,
        severity: "low",
      });
    }

    // Non-standard update URL. Companies host their own extensions, so for
    // policy installs it is expected.
    if (
      ext.updateUrl &&
      ext.installType !== "admin" &&
      !isStoreUpdateUrl(ext.updateUrl)
    ) {
      results.push({
        ruleId: "meta-custom-update-url",
        category: "metadata",
        description: `Non-standard update URL: ${ext.updateUrl}`,
        score: 15,
        severity: "high",
      });
    }

    // Missing or very short description
    if (!ext.description || ext.description.length < 10) {
      results.push({
        ruleId: "meta-no-description",
        category: "metadata",
        description: "Extension description is missing or very short",
        score: 5,
        severity: "low",
      });
    }

    // Suspicious name patterns. Provenance-scoped patterns (impersonation) are
    // skipped for Web Store / enterprise installs, where a brand-name prefix is
    // not evidence of impersonation; installType is Chrome's attested
    // provenance channel, so anything unexpected is treated as non-store
    // (fail-safe: score it). See Debt Map F-3.
    const isStoreProvenance =
      ext.installType === "normal" || ext.installType === "admin";
    for (const pattern of SUSPICIOUS_NAME_PATTERNS) {
      if (pattern.scope === "non-store" && isStoreProvenance) continue;
      if (pattern.regex.test(ext.name)) {
        results.push({
          ruleId: `meta-name-${pattern.id}`,
          category: "metadata",
          description: pattern.description,
          score: pattern.score,
          severity: pattern.severity,
        });
      }
    }

    // Cannot be disabled by user (not admin-installed)
    if (!ext.mayDisable && ext.installType !== "admin") {
      results.push({
        ruleId: "meta-cannot-disable",
        category: "metadata",
        description: "Extension cannot be disabled by user",
        score: 10,
        severity: "high",
      });
    }

    return results;
  },
};
