import { blocklistRule } from "./blocklist";
import { permissionsRule } from "./permissions";
import { hostPermissionsRule } from "./host-permissions";
import { installTypeRule } from "./install-type";
import { metadataRule } from "./metadata";
import { impersonationRule } from "./impersonation";
import { recentChangesRule } from "./recent-changes";
import { policyRule } from "./policy";
import { analysisRule } from "./analysis";
import type { ScoringRule } from "../types";

export const allRules: ScoringRule[] = [
  blocklistRule,
  permissionsRule,
  hostPermissionsRule,
  installTypeRule,
  metadataRule,
  impersonationRule,
  recentChangesRule,
  policyRule,
  analysisRule,
];
