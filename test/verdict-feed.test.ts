import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExt } from "./fixtures";
import {
  findVerdict,
  getVerdictFeed,
  openFeed,
  type ReviewedVerdict,
} from "../src/data/verdict-feed";
import { scoreAll } from "../src/scoring/engine";
import { setBlocklistData } from "../src/scoring/rules/blocklist";
import { VERDICT_FEED_INTERVAL_MS } from "../src/shared/constants";

const ID = makeExt().id;
const base64 = (data: ArrayBuffer) => Buffer.from(data).toString("base64");

async function makeKey() {
  const pair = (await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  return {
    publicKey: base64(await crypto.subtle.exportKey("raw", pair.publicKey)),
    sign: async (generatedAt: number, verdicts: ReviewedVerdict[] = []) => {
      const payload = JSON.stringify({ generatedAt, verdicts });
      const signature = await crypto.subtle.sign(
        "Ed25519",
        pair.privateKey,
        new TextEncoder().encode(payload)
      );
      return JSON.stringify({ payload, signature: base64(signature) });
    },
  };
}

describe("openFeed", () => {
  it("accepts our signature and nothing else", async () => {
    const [ours, theirs] = [await makeKey(), await makeKey()];
    const feed = await ours.sign(5);
    expect((await openFeed(feed, ours.publicKey)).generatedAt).toBe(5);
    await expect(openFeed(feed, theirs.publicKey)).rejects.toThrow("invalid");
    await expect(
      openFeed(feed.replace("5", "6"), ours.publicKey)
    ).rejects.toThrow("invalid");
    await expect(openFeed("{}", ours.publicKey)).rejects.toThrow("malformed");
  });
});

describe("getVerdictFeed", () => {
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
    fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
  });

  it("is off without a public key", async () => {
    expect(await getVerdictFeed("")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refreshes daily, keeping the last good feed over old or forged ones", async () => {
    const key = await makeKey();
    const forged = await (await makeKey()).sign(99);
    const versions: number[] = [];
    for (const body of [
      await key.sign(2),
      await key.sign(1),
      forged,
      await key.sign(3),
    ]) {
      fetchSpy.mockResolvedValueOnce(new Response(body));
      const feed = await getVerdictFeed(key.publicKey);
      versions.push(feed!.generatedAt);
      await getVerdictFeed(key.publicKey); // within the day: from storage
      vi.advanceTimersByTime(VERDICT_FEED_INTERVAL_MS);
    }
    expect(versions).toEqual([2, 2, 2, 3]);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });
});

describe("reviewed verdicts in the scan", () => {
  const scan = (verdict: Omit<ReviewedVerdict, "id" | "reason">) =>
    scoreAll([{ info: makeExt({ version: "2.0" }) }], {}, 1, {}, {
      generatedAt: 1,
      verdicts: [{ id: ID, reason: "Sends cookies away", ...verdict }],
    }).extensions[0]!;

  beforeEach(() => setBlocklistData(new Map()));

  it("raises the verdict of the affected version only", () => {
    expect(scan({ level: "malicious", versions: ["2.0"] })).toMatchObject({
      verdict: "dangerous",
      riskLevel: "red",
    });
    expect(scan({ level: "malicious", versions: ["1.0"] }).verdict).toBe("ok");
    expect(scan({ level: "suspicious" }).verdict).toBe("review");
  });

  it("finds nothing without a feed", () => {
    expect(findVerdict(null, ID, "1")).toBeUndefined();
  });
});
