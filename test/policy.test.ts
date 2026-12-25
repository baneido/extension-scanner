import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { makeExt } from "./fixtures";
import { scoreAll } from "../src/scoring/engine";
import { isSuppressible } from "../src/scoring/classification";
import { setBlocklistData } from "../src/scoring/rules/blocklist";
import { buildRemovalPolicy } from "../src/policy/chrome-policy";
import { reportScan } from "../src/policy/report";
import type { ManagedPolicy } from "../src/policy/managed-policy";
import { REPORT_INTERVAL_MS } from "../src/shared/constants";

const ID = makeExt().id;
const suspicious = {
  info: makeExt({ installType: "sideload", hostPermissions: ["<all_urls>"] }),
};

function verdict(policy: ManagedPolicy, history = {}) {
  return scoreAll([suspicious], history, 1, policy).extensions[0]!;
}

describe("organization stance", () => {
  beforeEach(() => setBlocklistData(new Map()));

  it("reports a blocked extension, which users cannot silence", () => {
    const ext = verdict({ blockedExtensionIds: [ID] });
    expect(ext).toMatchObject({ verdict: "blocked", riskLevel: "red" });
    expect(isSuppressible(ext)).toBe(false);
  });

  it("clears an approved extension", () => {
    expect(verdict({}).verdict).toBe("caution");
    expect(verdict({ approvedExtensionIds: [ID] }).verdict).toBe("powerful");
  });

  it("does not let approval cover malware or later updates", () => {
    const policy = { approvedExtensionIds: [ID] };
    const change = {
      at: 1,
      fromVersion: "1",
      toVersion: "2",
      addedPermissions: ["cookies"],
      removedPermissions: [],
      addedHosts: [],
      removedHosts: [],
      gainedAllSites: false,
    };
    expect(verdict(policy, { [ID]: { changes: [change] } }).verdict).toBe(
      "caution"
    );
    setBlocklistData(new Map([[ID, { reason: "bad", source: "test" }]]));
    expect(verdict(policy).verdict).toBe("malware");
  });
});

describe("managed schema", () => {
  it("declares exactly the settings the code reads", () => {
    const schema = JSON.parse(
      readFileSync("public/managed-schema.json", "utf8")
    );
    const source = readFileSync("src/policy/managed-policy.ts", "utf8");
    const body = /interface ManagedPolicy \{([^}]*)\}/.exec(source)![1]!;
    const fields = [...body.matchAll(/(\w+)\?:/g)].map((m) => m[1]);
    expect(Object.keys(schema.properties)).toEqual(fields);
  });
});

describe("buildRemovalPolicy", () => {
  it("removes each extension", () => {
    expect(buildRemovalPolicy([verdict({})])).toMatchObject({
      ExtensionSettings: { [ID]: { installation_mode: "removed" } },
    });
  });
});

describe("reportScan", () => {
  beforeEach(() => setBlocklistData(new Map()));
  const policy = { reportUrl: "https://it.example/scan", reportToken: "t" };
  const scan = (at: number, version = "1") =>
    scoreAll([{ info: makeExt({ version }) }], {}, at);
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store: Record<string, unknown> = {};
    (globalThis as any).chrome = {
      runtime: { getManifest: () => ({ version: "9" }) },
      storage: {
        local: {
          get: async (key: string) => structuredClone({ [key]: store[key] }),
          set: async (items: object) => void Object.assign(store, items),
        },
      },
    };
    fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends nothing without an https address from policy", async () => {
    await reportScan(scan(1), {});
    await reportScan(scan(1), { reportUrl: "http://it.example/scan" });
    await reportScan(scan(1), { reportUrl: "nonsense" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends verdicts, then again only on a change or after a day", async () => {
    const start = REPORT_INTERVAL_MS * 10;
    await reportScan(scan(start), policy);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe(policy.reportUrl);
    expect(init.headers.Authorization).toBe("Bearer t");
    expect(JSON.parse(init.body).extensions).toMatchObject([
      { id: ID, verdict: "ok" },
    ]);

    await reportScan(scan(start + 1), policy);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await reportScan(scan(start + 2, "2"), policy);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    await reportScan(scan(start + 2 + REPORT_INTERVAL_MS, "2"), policy);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const clients = fetchSpy.mock.calls.map((c) => JSON.parse(c[1].body).clientId);
    expect(new Set(clients).size).toBe(1);
  });

  it("tries again on the next scan after a failure", async () => {
    fetchSpy.mockResolvedValueOnce(new Response("", { status: 500 }));
    await reportScan(scan(1), policy);
    await reportScan(scan(2), policy);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
