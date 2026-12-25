import type { RuleResult } from "../shared/types";

/** Facts about an extension that are not part of ExtensionInfo. */
export interface ScanContext {
  // Whether Chrome says the extension can read and change data on every site,
  // by any means. Undefined when that could not be determined.
  allSitesAccess?: boolean;
}

export interface ScoringRule {
  id: string;
  category: string;
  evaluate(
    ext: chrome.management.ExtensionInfo,
    context?: ScanContext
  ): RuleResult[];
}
