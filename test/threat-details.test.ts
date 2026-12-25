import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractDetails,
  loadThreatDetails,
  updateThreatDetails,
} from "../src/data/threat-details";
import { responseSteps } from "../src/response/guidance";
import { THREAT_DETAILS_RETRY_MS } from "../src/shared/constants";

const feed = {
  extensions: [
    null,
    {
      ext_id: "a",
      threat_types: ["session-hijack", 7],
      behavioral: "malicious",
      notes: "n".repeat(5000),
      article: "javascript:alert(1)",
      source: "https://example.com/report",
      date_discovered: "2026-01-02",
    },
    { ext_id: "b", classification_divergent: true, notes: "Stub entry imported" },
    { ext_id: "other" },
  ],
};

describe("extractDetails", () => {
  it("keeps only the wanted entries and their valid fields", () => {
    const found = extractDetails(feed, ["a", "b", "missing"]);
    expect([...found.keys()]).toEqual(["a", "b"]);
    expect(found.get("a")).toMatchObject({
      threatTypes: ["session-hijack"],
      confidence: "confirmed",
      articleUrl: "https://example.com/report",
      discoveredOn: "2026-01-02",
    });
    expect(found.get("a")?.notes?.length).toBeLessThan(700);
    expect(found.get("b")).toMatchObject({
      confidence: "disputed",
      threatTypes: [],
      notes: undefined,
      articleUrl: undefined,
    });
  });

  it("rejects a payload of another shape", () => {
    expect(() => extractDetails({ list: [] }, ["a"])).toThrow();
    expect(() => extractDetails(null, ["a"])).toThrow();
  });
});

describe("updateThreatDetails", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000_000_000 });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const store: Record<string, unknown> = {};
    (globalThis as any).chrome = {
      storage: {
        local: {
          get: async (key: string) => ({ [key]: store[key] }),
          set: async (items: object) => void Object.assign(store, items),
        },
      },
    };
    fetchSpy = vi.fn(async () => new Response(JSON.stringify(feed)));
    vi.stubGlobal("fetch", fetchSpy);
  });

  it("downloads nothing while no installed extension is listed", async () => {
    await updateThreatDetails([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fetches once per extension, even when the feed has nothing on it", async () => {
    await updateThreatDetails(["a", "missing"]);
    await updateThreatDetails(["a", "missing"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const details = await loadThreatDetails();
    expect(details["a"]?.confidence).toBe("confirmed");
    expect(details["missing"]).toBeNull();
  });

  it("retries a failure a day later, or at once for a new extension", async () => {
    fetchSpy.mockRejectedValue(new Error("offline"));
    await updateThreatDetails(["a"]);
    await updateThreatDetails(["a"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await updateThreatDetails(["a", "b"]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(THREAT_DETAILS_RETRY_MS);
    await updateThreatDetails(["a", "b"]);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });
});

describe("responseSteps", () => {
  const mentions = (types: string[], text: string) =>
    responseSteps(types).some((step) => step.includes(text));

  it("always starts with stopping the extension", () => {
    expect(responseSteps(["adware"])[0]).toMatch(/^Disable or remove/);
  });

  it("covers accounts unless the threat stays in the browser", () => {
    expect(mentions(["session-hijack"], "Sign out")).toBe(true);
    expect(mentions(["adware"], "Sign out")).toBe(false);
    expect(mentions(["adware", "spyware"], "Sign out")).toBe(true);
  });

  it("gives the full advice when the threat is unknown", () => {
    for (const types of [[], ["something-new"]]) {
      expect(mentions(types, "Sign out")).toBe(true);
    }
    expect(mentions([], "search engine")).toBe(true);
  });
});
