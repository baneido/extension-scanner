import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  analyzePackage,
  compareReports,
  type AnalysisReport,
} from "../analyzer/analyze";
import { readPackage } from "../analyzer/package-reader";
import { checkVerdicts } from "../analyzer/verdicts";
import reviewed from "../analyzer/verdicts.json";

function pack(files: Record<string, unknown>): Map<string, Uint8Array> {
  return new Map(
    Object.entries({
      "manifest.json": { name: "Demo", version: "1.0" },
      ...files,
    }).map(([name, content]) => [
      name,
      new TextEncoder().encode(
        typeof content === "string" ? content : JSON.stringify(content)
      ),
    ])
  );
}

const findingIds = (files: Record<string, unknown>) =>
  analyzePackage(pack(files)).findings.map((f) => f.id);

/** A ZIP as the store builds them; enough of the format for our reader. */
function zip(files: Record<string, string>, compress = true): Buffer {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = compress ? deflateRawSync(text) : Buffer.from(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(compress ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, Buffer.from(name), data);
    directory.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...directory, end]);
}

describe("readPackage", () => {
  const files = { "manifest.json": "{}", "js/a.js": "x".repeat(5000) };

  it.each([true, false])("reads a ZIP (compressed: %s)", async (compress) => {
    const pkg = await readPackage(zip(files, compress));
    expect(pkg.id).toBeNull();
    expect([...pkg.files.keys()]).toEqual(["manifest.json", "js/a.js"]);
    expect(pkg.files.get("js/a.js")).toHaveLength(5000);
  });

  it("reads a CRX and the ID it was signed for", async () => {
    // SignedData { crx_id (1): 16 bytes } inside signed_header_data (10000).
    const signedData = Buffer.concat([
      Buffer.from([0x0a, 16]),
      Buffer.alloc(16, 0x0f),
    ]);
    const header = Buffer.concat([
      Buffer.from([0x12, 2, 1, 2]), // an unrelated field to skip
      Buffer.from([0x82, 0xf1, 0x04, signedData.length]),
      signedData,
    ]);
    const start = Buffer.from("Cr24\x03\0\0\0\0\0\0\0", "latin1");
    start.writeUInt32LE(header.length, 8);
    const pkg = await readPackage(Buffer.concat([start, header, zip(files)]));
    expect(pkg.id).toBe("ap".repeat(16));
    expect(pkg.files.size).toBe(2);
  });

  it("rejects anything else", async () => {
    await expect(readPackage(Buffer.from("<html>"))).rejects.toThrow();
  });
});

describe("analyzePackage", () => {
  it("finds nothing in ordinary code", () => {
    expect(
      findingIds({
        "bg.js":
          'const r = await fetch("https://api.example.com/x"); const t = await r.text(); show(t); if (isFunction(t)) import("./local.js");',
        "popup.html": '<script src="popup.js"></script>',
      })
    ).toEqual([]);
  });

  it.each([
    ["remote-import", { "a.js": 'importScripts("https://x.example/a.js")' }],
    ["remote-eval", { "a.js": "fetch(u).then(r=>r.text()).then(t=>eval(t))" }],
    ["remote-eval", { "a.js": "new Function(await get())()" }],
    ["all-cookies", { "a.js": "chrome.cookies.getAll({}, send)" }],
    ["obfuscated", { "a.js": "var _0x1a2b3c=1;".repeat(50) }],
    [
      "remote-script-tag",
      { "a.html": "<script async src='//cdn.example/x.js'></script>" },
    ],
  ])("finds %s", (id, files) => {
    expect(findingIds(files)).toEqual([id]);
  });

  it("finds the search and homepage overrides Chrome does not report", () => {
    const report = analyzePackage(
      pack({
        "manifest.json": {
          chrome_settings_overrides: {
            search_provider: { search_url: "https://find.example/?q=%s" },
            homepage: "https://find.example/",
          },
        },
      })
    );
    expect(report.findings.map((f) => f.id)).toEqual([
      "overrides-search",
      "overrides-homepage",
    ]);
    expect(report.findings[0]?.description).toContain("find.example");
  });

  it("finds rules that strip security headers", () => {
    const withHeader = (header: string, operation: string) =>
      findingIds({
        "manifest.json": {
          declarative_net_request: { rule_resources: [{ path: "/r.json" }] },
        },
        "r.json": [{ action: { responseHeaders: [{ header, operation }] } }],
      });
    expect(withHeader("Content-Security-Policy", "remove")).toHaveLength(1);
    expect(withHeader("X-Frame-Options", "remove")).toHaveLength(1);
    expect(withHeader("Set-Cookie", "remove")).toEqual([]);
    expect(withHeader("Content-Security-Policy", "set")).toEqual([]);
  });

  it("reads a localized name and a manifest with comments", () => {
    const report = analyzePackage(
      pack({
        "manifest.json":
          '{ "name": "__MSG_appName__", // a comment\n "version": "2", "homepage_url": "https://x.example" }',
        "_locales/en/messages.json": { AppName: { message: "Real Name" } },
      })
    );
    expect(report).toMatchObject({ name: "Real Name", version: "2" });
  });

  it("rejects a package without a manifest", () => {
    expect(() => analyzePackage(new Map())).toThrow();
  });
});

describe("compareReports", () => {
  const report = (over: Partial<AnalysisReport>): AnalysisReport => ({
    name: "Demo",
    version: "1",
    permissions: ["cookies"],
    hosts: ["api.example.com"],
    findings: [],
    score: 0,
    ...over,
  });

  it("notes a new server although the permissions are the same", () => {
    expect(
      compareReports(
        report({}),
        report({ version: "2", hosts: ["api.example.com", "evil.example"] })
      )
    ).toEqual(["New servers: evil.example"]);
  });

  it("is silent when only the version or less changed", () => {
    expect(
      compareReports(report({}), report({ version: "2", hosts: [] }))
    ).toEqual([]);
  });
});

describe("checkVerdicts", () => {
  const good = {
    id: "a".repeat(32),
    level: "malicious",
    reason: "Sends cookies to evil.example",
  };

  it("accepts the committed verdicts", () => {
    expect(() => checkVerdicts(reviewed)).not.toThrow();
    expect(checkVerdicts([{ ...good, versions: ["1.2.3"] }])).toHaveLength(1);
  });

  it.each([
    [{ ...good, id: "short" }],
    [{ ...good, level: "bad" }],
    [{ ...good, reason: "" }],
    [{ ...good, versions: [] }],
    [{ ...good, versions: "1.0" }],
  ])("rejects %j", (verdict) => {
    expect(() => checkVerdicts([verdict])).toThrow();
  });

  it("rejects duplicates", () => {
    expect(() => checkVerdicts([good, good])).toThrow("twice");
  });
});
