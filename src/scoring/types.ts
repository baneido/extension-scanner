import type { ReviewedVerdict } from "../data/verdict-feed";
import type { ExtensionChange, RuleResult } from "../shared/types";

/** An installed extension with the facts ExtensionInfo leaves out. */
export interface InspectedExtension {
  info: chrome.management.ExtensionInfo;
  // Whether Chrome says the extension can read and change data on every site,
  // by any means. Undefined when that could not be determined.
  allSitesAccess?: boolean;
}

/** Facts about an extension that are not part of ExtensionInfo. */
export interface ScanContext {
  allSitesAccess?: boolean;
  // Changes observed recently enough to count as evidence, oldest first.
  recentChanges?: ExtensionChange[];
  // The published review of this version's contents, if there is one.
  reviewed?: ReviewedVerdict;
  // Decided by the administrator of a managed browser.
  orgStance?: "blocked" | "approved";
}

export interface ScoringRule {
  id: string;
  // "permissions" and "host-permissions" describe access; any other category
  // counts as evidence (see classification.ts).
  category: string;
  evaluate(
    ext: chrome.management.ExtensionInfo,
    context?: ScanContext
  ): RuleResult[];
}
