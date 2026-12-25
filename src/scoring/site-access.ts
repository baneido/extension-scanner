/**
 * Find which extensions can read and change data on every site.
 *
 * ExtensionInfo.hostPermissions omits content-script matches and the reach of
 * permissions such as "proxy", so an extension that injects a script into every
 * page looks like it has no site access at all. Chrome's own permission
 * warnings do cover these cases. They are localized text, so instead of
 * hard-coding a string we ask Chrome for the warning of a reference manifest
 * that requests all sites and look for the same text.
 *
 * Extensions whose access cannot be determined are left out of the map.
 */
export async function findAllSitesAccess(
  extensions: chrome.management.ExtensionInfo[]
): Promise<Map<string, boolean>> {
  const access = new Map<string, boolean>();

  let allSitesWarnings: string[];
  try {
    allSitesWarnings = await chrome.management.getPermissionWarningsByManifest(
      JSON.stringify({
        manifest_version: 3,
        name: "All-sites reference",
        version: "1.0",
        host_permissions: ["<all_urls>"],
      })
    );
  } catch (error) {
    console.error("[ExtScanner] Could not get the all-sites warning:", error);
    return access;
  }
  if (allSitesWarnings.length === 0) return access;

  await Promise.all(
    extensions.map(async (ext) => {
      try {
        const warnings = await chrome.management.getPermissionWarningsById(
          ext.id
        );
        access.set(
          ext.id,
          allSitesWarnings.every((warning) => warnings.includes(warning))
        );
      } catch (error) {
        // E.g. uninstalled mid-scan. One extension must not abort the scan.
        console.warn(
          `[ExtScanner] Could not read permission warnings for ${ext.id}:`,
          error
        );
      }
    })
  );
  return access;
}
