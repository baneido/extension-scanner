import type { ScoredExtension } from "../shared/types";

/**
 * Chrome's ExtensionSettings policy that uninstalls these extensions on every
 * managed browser and prevents them from being installed again.
 */
export function buildRemovalPolicy(extensions: ScoredExtension[]): object {
  return {
    ExtensionSettings: Object.fromEntries(
      extensions.map((ext) => [
        ext.id,
        {
          installation_mode: "removed",
          blocked_install_message: "Blocked as a security risk.",
        },
      ])
    ),
  };
}
