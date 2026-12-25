import type { PackageFiles } from "./package-reader.ts";

/** Something in the package's contents that chrome.management cannot show. */
export interface Finding {
  id: string;
  description: string;
  score: number;
  // Where it was found, for the person who reviews it.
  files: string[];
}

export interface AnalysisReport {
  name: string;
  version: string;
  permissions: string[];
  // Sites named anywhere in the code, sorted.
  hosts: string[];
  findings: Finding[];
  score: number;
}

interface Manifest {
  name?: string;
  version?: string;
  permissions?: unknown[];
  host_permissions?: unknown[];
  chrome_settings_overrides?: {
    search_provider?: { search_url?: string };
    homepage?: string;
    startup_pages?: string[];
  };
  declarative_net_request?: { rule_resources?: Array<{ path?: string }> };
}

/** Patterns in scripts. Each names a way to hide or to do harm. */
const SCRIPT_CHECKS = [
  {
    id: "remote-import",
    description: "Loads and runs code from a server",
    score: 40,
    pattern: /\b(?:importScripts|import)\s*\(\s*["'`]https?:\/\//,
  },
  {
    id: "remote-eval",
    description: "Runs text as code that it receives from a server",
    score: 40,
    // eval or Function within reach of a response's text.
    pattern:
      /(?:\.text\(\)|responseText)[\s\S]{0,300}?\b(?:eval|new\s+Function|Function)\s*\(|\b(?:eval|new\s+Function)\s*\(\s*(?:await\b|[\w$.]*responseText)/,
  },
  {
    id: "all-cookies",
    description: "Reads the cookies of every site at once",
    score: 15,
    pattern: /\bcookies\.getAll\s*\(\s*\{\s*\}/,
  },
];

// Renamed identifiers left by the common JavaScript obfuscators. Minified code
// has none; a library quoting one or two is not obfuscated.
const OBFUSCATED_NAME = /\b_0x[0-9a-f]{4,6}\b/g;
const OBFUSCATED_MIN_COUNT = 40;

// Removing these from responses disarms the protections of the sites visited.
const PROTECTIVE_HEADERS = new Set([
  "content-security-policy",
  "x-frame-options",
]);

export function analyzePackage(files: PackageFiles): AnalysisReport {
  const manifest = parseJson(files.get("manifest.json")) as Manifest | null;
  if (!manifest || typeof manifest !== "object") {
    throw new Error("No readable manifest.json");
  }

  const found = new Map<string, Finding>();
  const add = (finding: Omit<Finding, "files">, file: string) => {
    const existing = found.get(finding.id);
    if (existing) existing.files.push(file);
    else {
      const { id, description, score } = finding;
      found.set(id, { id, description, score, files: [file] });
    }
  };

  checkOverrides(manifest, add);
  for (const { path } of manifest.declarative_net_request?.rule_resources ??
    []) {
    const file = path?.replace(/^\//, "") ?? "";
    if (stripsProtection(parseJson(files.get(file)))) {
      add(
        {
          id: "strips-security-headers",
          description: "Removes security headers from the sites you visit",
          score: 25,
        },
        file
      );
    }
  }

  const hosts = new Set<string>();
  for (const [file, content] of files) {
    const isScript = /\.[cm]?js$/i.test(file);
    const isPage = /\.html?$/i.test(file);
    if (!isScript && !isPage && !/\.json$/i.test(file)) continue;
    const text = decode(content);
    for (const host of hostsIn(text)) hosts.add(host);

    if (isPage && /<script\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//i.test(text)) {
      add(
        {
          id: "remote-script-tag",
          description: "A page of the extension loads a script from a server",
          score: 30,
        },
        file
      );
    }
    if (isScript) {
      for (const check of SCRIPT_CHECKS) {
        if (check.pattern.test(text)) add(check, file);
      }
      const hidden = text.match(OBFUSCATED_NAME)?.length ?? 0;
      if (hidden >= OBFUSCATED_MIN_COUNT) {
        add(
          {
            id: "obfuscated",
            description: "Hides its code by obfuscation, which the store forbids",
            score: 30,
          },
          file
        );
      }
    }
  }

  const findings = [...found.values()].sort((a, b) => b.score - a.score);
  return {
    name: localizedName(manifest, files),
    version: manifest.version ?? "",
    permissions: [
      ...(manifest.permissions ?? []),
      ...(manifest.host_permissions ?? []),
    ]
      .filter((p): p is string => typeof p === "string")
      .sort(),
    hosts: [...hosts].sort(),
    findings,
    score: findings.reduce((sum, f) => sum + f.score, 0),
  };
}

/**
 * What an update changed, in words, for a reviewer. A hijacked developer
 * account usually shows as a new server in otherwise familiar code.
 */
export function compareReports(
  before: AnalysisReport,
  after: AnalysisReport
): string[] {
  const added = (a: string[], b: string[]) => b.filter((x) => !a.includes(x));
  const notes: string[] = [];
  const permissions = added(before.permissions, after.permissions);
  if (permissions.length > 0) {
    notes.push(`New permissions: ${permissions.join(", ")}`);
  }
  const hosts = added(before.hosts, after.hosts);
  if (hosts.length > 0) notes.push(`New servers: ${hosts.join(", ")}`);
  const known = before.findings.map((f) => f.id);
  for (const finding of after.findings) {
    if (!known.includes(finding.id)) {
      notes.push(`${finding.description} (${finding.files.join(", ")})`);
    }
  }
  if (before.name !== after.name) {
    notes.push(`Renamed from "${before.name}" to "${after.name}"`);
  }
  return notes;
}

function checkOverrides(
  manifest: Manifest,
  add: (finding: Omit<Finding, "files">, file: string) => void
): void {
  const overrides = manifest.chrome_settings_overrides;
  if (overrides?.search_provider) {
    add(
      {
        id: "overrides-search",
        description: `Replaces your search engine with ${
          hostsIn(overrides.search_provider.search_url ?? "")[0] ?? "its own"
        }`,
        score: 25,
      },
      "manifest.json"
    );
  }
  if (overrides?.homepage || overrides?.startup_pages) {
    add(
      {
        id: "overrides-homepage",
        description: "Replaces your home page or startup pages",
        score: 20,
      },
      "manifest.json"
    );
  }
}

function stripsProtection(rules: unknown): boolean {
  if (!Array.isArray(rules)) return false;
  return rules.some((rule) => {
    const headers = rule?.action?.responseHeaders;
    return (
      Array.isArray(headers) &&
      headers.some(
        (h) =>
          h?.operation === "remove" &&
          PROTECTIVE_HEADERS.has(String(h.header).toLowerCase())
      )
    );
  });
}

function hostsIn(text: string): string[] {
  const urls = text.matchAll(
    /\b(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi
  );
  return [...new Set([...urls].map((match) => match[1]!.toLowerCase()))];
}

function localizedName(manifest: Manifest, files: PackageFiles): string {
  const name = manifest.name ?? "";
  const key = /^__MSG_(\w+)__$/.exec(name)?.[1]?.toLowerCase();
  if (!key) return name;
  const locale =
    (manifest as { default_locale?: string }).default_locale ?? "en";
  const messages = parseJson(files.get(`_locales/${locale}/messages.json`));
  for (const [id, entry] of Object.entries(messages ?? {})) {
    if (id.toLowerCase() === key) {
      return (entry as { message?: string })?.message ?? name;
    }
  }
  return name;
}

function decode(content: Uint8Array): string {
  return new TextDecoder().decode(content);
}

function parseJson(content: Uint8Array | undefined): unknown {
  if (!content) return null;
  try {
    return JSON.parse(decode(content));
  } catch {
    // Chrome also accepts comments in the manifest; nothing else here has them.
    try {
      return JSON.parse(
        decode(content).replace(
          /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
          (_match, string: string | undefined) => string ?? ""
        )
      );
    } catch {
      return null;
    }
  }
}
