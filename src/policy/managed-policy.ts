import { loadPreferences } from "../storage/store";
import type { UserPreferences } from "../shared/types";

/** Settings an administrator can enforce; see public/managed-schema.json. */
export interface ManagedPolicy {
  blockedExtensionIds?: string[];
  approvedExtensionIds?: string[];
  allowUserSuppression?: boolean;
  notifyOnNewRedExtension?: boolean;
  notifyOnNewYellowExtension?: boolean;
  notifyOnExtensionChange?: boolean;
  reportUrl?: string;
  reportToken?: string;
  reportLabel?: string;
}

/** The enforced settings; empty on browsers that are not managed. */
export async function loadManagedPolicy(): Promise<ManagedPolicy> {
  try {
    // Chrome validates the values against the schema and drops invalid ones.
    return (await chrome.storage.managed.get()) as ManagedPolicy;
  } catch (error) {
    console.warn("[ExtScanner] Could not read managed settings:", error);
    return {};
  }
}

/** The user's preferences as they apply once policy has its say. */
export function applyPolicy(
  prefs: UserPreferences,
  policy: ManagedPolicy
): UserPreferences {
  const suppressible = policy.allowUserSuppression !== false;
  return {
    ...prefs,
    notifyOnNewRedExtension:
      policy.notifyOnNewRedExtension ?? prefs.notifyOnNewRedExtension,
    notifyOnNewYellowExtension:
      policy.notifyOnNewYellowExtension ?? prefs.notifyOnNewYellowExtension,
    notifyOnExtensionChange:
      policy.notifyOnExtensionChange ?? prefs.notifyOnExtensionChange,
    dismissedExtensionIds: suppressible ? prefs.dismissedExtensionIds : [],
    customAllowlist: suppressible ? prefs.customAllowlist : [],
  };
}

/** For acting on preferences. To edit them, use updatePreferences(). */
export async function loadEffectivePreferences(): Promise<UserPreferences> {
  const [prefs, policy] = await Promise.all([
    loadPreferences(),
    loadManagedPolicy(),
  ]);
  return applyPolicy(prefs, policy);
}
