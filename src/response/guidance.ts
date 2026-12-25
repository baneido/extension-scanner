// What the user should do after a known-malware extension was installed.

// Threats that can cost the user an account. Anything not listed below as
// limited to the browser is assumed to, because the feed is often incomplete.
const BROWSER_ONLY_THREATS = new Set([
  "adware",
  "browser-hijack",
  "click-fraud",
  "malvertising",
]);
const SETTINGS_THREATS = new Set(["adware", "browser-hijack", "malvertising"]);

/** Steps in the order to take them, given the feed's threat types. */
export function responseSteps(threatTypes: string[]): string[] {
  const steps = ["Disable or remove the extension, before anything else."];

  const accountsAtRisk =
    threatTypes.length === 0 ||
    threatTypes.some((type) => !BROWSER_ONLY_THREATS.has(type));
  if (accountsAtRisk) {
    steps.push(
      "Sign out of all devices in your email, banking, work and social accounts. A stolen session keeps working even after a password change.",
      "Change those passwords, email first, and turn on two-step verification.",
      "Check recent sign-ins and connected apps in those accounts, and remove what you do not recognize.",
      "If you used a crypto wallet in this browser, move the funds to a new wallet with a new recovery phrase.",
      "If this is a work computer, tell your IT or security team."
    );
  }
  if (
    threatTypes.length === 0 ||
    threatTypes.some((type) => SETTINGS_THREATS.has(type))
  ) {
    steps.push(
      "Check your search engine at chrome://settings/search and your startup pages at chrome://settings/onStartup. If they were changed, reset them at chrome://settings/reset."
    );
  }
  return steps;
}
