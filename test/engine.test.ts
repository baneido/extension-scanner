import { describe, it, expect, beforeEach } from "vitest";
import { makeExt } from "./fixtures";
import { scoreAll, scoreExtension } from "../src/scoring/engine";
import { setBlocklistData } from "../src/scoring/rules/blocklist";
import { RECENT_CHANGE_MS } from "../src/shared/constants";
import type { ExtensionHistoryMap } from "../src/shared/types";

// Verdicts from the combination of access and evidence (constants.ts).

describe("scoreExtension", () => {
  beforeEach(() => {
    setBlocklistData(new Map());
  });

  it("finds nothing on a clean extension", () => {
    const scored = scoreExtension(makeExt());
    expect(scored).toMatchObject({ verdict: "ok", riskLevel: "green" });
    expect(scored.ruleResults).toEqual([]);
  });

  it("copies through extension metadata and maps icons", () => {
    const scored = scoreExtension(
      makeExt({
        id: "abcdefghijklmnopabcdefghijklmnop",
        name: "Demo",
        version: "2.3.4",
        icons: [{ size: 48, url: "https://example.com/i.png" }],
      })
    );
    expect(scored.id).toBe("abcdefghijklmnopabcdefghijklmnop");
    expect(scored.name).toBe("Demo");
    expect(scored.version).toBe("2.3.4");
    expect(scored.icons).toEqual([
      { size: 48, url: "https://example.com/i.png" },
    ]);
  });

  // Broad access starts at 30 points; evidence needs 15/40 with it, 20 without.
  const broad = { hostPermissions: ["<all_urls>"] };

  it("does not warn about powerful access alone, however broad", () => {
    const scored = scoreExtension(
      makeExt({
        ...broad,
        permissions: ["cookies", "webRequest", "history", "debugger"],
      })
    );
    expect(scored.accessScore).toBeGreaterThan(100);
    expect(scored.evidenceScore).toBe(0);
    expect(scored).toMatchObject({ verdict: "powerful", riskLevel: "green" });
  });

  it.each([
    ["ok", {}, { homepageUrl: "" }],
    ["powerful", broad, { homepageUrl: "" }],
    ["caution", broad, { installType: "development" }],
    ["review", {}, { installType: "sideload" }],
    ["caution", broad, { installType: "sideload" }],
    ["dangerous", broad, { installType: "sideload", updateUrl: "https://x.example/u" }],
    ["review", {}, { installType: "sideload", updateUrl: "https://x.example/u" }],
  ] as const)("%s: access %j with evidence %j", (verdict, access, evidence) => {
    const scored = scoreExtension(
      makeExt({ ...access, ...evidence } as Partial<chrome.management.ExtensionInfo>)
    );
    expect(scored.verdict).toBe(verdict);
  });

  it("calls a blocklisted extension malware whatever its access", () => {
    const id = "blockedblockedblockedblockedbloc";
    setBlocklistData(new Map([[id, { reason: "bad", source: "test" }]]));
    const scored = scoreExtension(makeExt({ id }));
    expect(scored).toMatchObject({ verdict: "malware", riskLevel: "red" });
  });
});

describe("scoreAll", () => {
  const change = {
    fromVersion: "1",
    toVersion: "2",
    addedPermissions: ["cookies"],
    removedPermissions: [],
    addedHosts: [],
    removedHosts: [],
    gainedAllSites: false,
  };
  const historyWithChangeAt = (at: number): ExtensionHistoryMap => ({
    [makeExt().id]: {
      firstSeenAt: 0,
      lastSeenAt: 0,
      snapshot: {
        version: "2",
        name: "",
        uiLanguage: null,
        permissions: [],
        hostPermissions: [],
      },
      changes: [{ at, ...change }],
    },
  });

  it("counts access gained in an update as evidence, for a while", () => {
    const now = RECENT_CHANGE_MS * 2;
    const verdictAt = (at: number) =>
      scoreAll([{ info: makeExt() }], historyWithChangeAt(at), now)
        .extensions[0]?.verdict;
    expect(verdictAt(now - 1)).toBe("review");
    expect(verdictAt(now - RECENT_CHANGE_MS - 1)).toBe("ok");
  });

  it("puts the worst verdict first and counts risk levels", () => {
    const result = scoreAll(
      [
        { info: makeExt({ id: "a" }) },
        { info: makeExt({ id: "b", installType: "sideload" }) },
      ],
      {},
      1
    );
    expect(result.extensions.map((e) => e.id)).toEqual(["b", "a"]);
    expect(result.summary).toEqual({ total: 2, red: 0, yellow: 1, green: 1 });
  });
});
