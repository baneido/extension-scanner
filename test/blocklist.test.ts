import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  MAX_BLOCKLIST_CHARS,
  parseBlocklistText,
} from "../src/data/blocklist-parser";
import {
  getBlocklist,
  getBlocklistStatus,
  refreshBlocklist,
} from "../src/data/blocklist-fetcher";
import {
  FALLBACK_GENERATED_AT,
  FALLBACK_MALICIOUS_IDS,
} from "../src/data/blocklist-fallback";

const A = "a".repeat(32);
const B = "b".repeat(32);

function feed(ids: string[], generated = "2026-12-02 07:49", total = ids.length) {
  return [
    "# Malicious Chrome Extension IOC Database",
    `# Generated: ${generated} UTC`,
    `# Total: ${total} extension IDs`,
    "#",
    ...ids.map((id) => `${id}  # Some name [adware]`),
    "",
  ].join("\n");
}

describe("parseBlocklistText", () => {
  it("reads ids and the generation date, ignoring names", () => {
    expect(parseBlocklistText(feed([A, B]))).toEqual({
      ids: [A, B],
      generatedAt: Date.UTC(2026, 11, 2, 7, 49),
    });
  });

  it("accepts bare ids, CRLF line ends and duplicates", () => {
    expect(parseBlocklistText(`${A}\r\n${B}\r\n${A}`)).toEqual({
      ids: [A, B],
      generatedAt: null,
    });
  });

  it("never takes an id or header from inside an extension name", () => {
    const parsed = parseBlocklistText(
      `${A}  # ${B}\n# Generated: 2099-01-01 00:00 UTC\n# Total: 999999\n`
    );
    expect(parsed).toEqual({ ids: [A], generatedAt: null });
  });

  it("rejects truncated, tiny, empty, wrong-type and oversized responses", () => {
    expect(() => parseBlocklistText(feed([A], undefined, 9612))).toThrow(/incomplete/);
    expect(() => parseBlocklistText(feed([A, B]), 100)).toThrow(/implausibly small/);
    expect(() => parseBlocklistText("")).toThrow(/no valid/);
    expect(() => parseBlocklistText("<!DOCTYPE html><p>Not found")).toThrow(/no valid/);
    expect(() => parseBlocklistText("x".repeat(MAX_BLOCKLIST_CHARS + 1))).toThrow(/too large/);
  });
});

describe("getBlocklist / refreshBlocklist", () => {
  const HOUR = 60 * 60 * 1000;
  const start = FALLBACK_GENERATED_AT + 30 * 24 * HOUR;
  let store: Record<string, any>;
  let fetchMock: ReturnType<typeof vi.fn>;

  // A plausible live list: everything in the snapshot plus one new id.
  const NEW_ID = "p".repeat(32);
  const live = (generated: string) =>
    feed([...FALLBACK_MALICIOUS_IDS.keys(), NEW_ID], generated);
  const respond = (text: string) => async () => ({ ok: true, text: async () => text });

  beforeEach(() => {
    vi.useFakeTimers({ now: start });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    store = {};
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: async (keys: string | string[]) =>
            Object.fromEntries(
              [keys].flat().filter((k) => k in store).map((k) => [k, store[k]])
            ),
          set: async (items: object) => void Object.assign(store, items),
        },
      },
    };
    fetchMock = vi.fn(respond(live("2099-01-01 00:00")));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("fetches, caches, and serves the cache until it expires", async () => {
    expect((await getBlocklist()).has(NEW_ID)).toBe(true);
    expect((await getBlocklist()).has(NEW_ID)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(start + 25 * HOUR);
    await getBlocklist();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("prefers the shipped snapshot over an older cache, including the legacy format", async () => {
    store["blocklistCache"] = [[A, { reason: "", source: "" }]];
    store["blocklistUpdatedAt"] = FALLBACK_GENERATED_AT - HOUR;
    fetchMock.mockRejectedValue(new Error("offline"));
    expect((await getBlocklist()).size).toBe(FALLBACK_MALICIOUS_IDS.size);
  });

  it("still serves a legacy cache that is newer than the snapshot", async () => {
    store["blocklistCache"] = [[A, { reason: "", source: "" }]];
    store["blocklistUpdatedAt"] = start - HOUR;
    expect([...(await getBlocklist()).keys()]).toEqual([A]);
  });

  it("backs off after failures, doubling the wait, and recovers", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await getBlocklist();
    await getBlocklist();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(start + 0.6 * HOUR);
    await getBlocklist();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.setSystemTime(start + 1.2 * HOUR); // second wait is an hour
    await getBlocklist();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockImplementation(respond(live("2099-01-01 00:00")));
    expect((await refreshBlocklist()).has(NEW_ID)).toBe(true); // ignores backoff
    expect(await getBlocklistStatus()).toMatchObject({
      lastFetchOk: true,
      consecutiveFailures: 0,
    });
  });

  it("keeps a failed refresh visible while a fresh cache is served", async () => {
    await getBlocklist();
    fetchMock.mockRejectedValue(new Error("offline"));
    await refreshBlocklist();
    expect((await getBlocklist()).has(NEW_ID)).toBe(true);
    expect((await getBlocklistStatus()).lastFetchOk).toBe(false);
  });
});
