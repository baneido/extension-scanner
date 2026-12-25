import { describe, it, expect, vi } from "vitest";
import { makeExt } from "./fixtures";
import { findAllSitesAccess } from "../src/scoring/site-access";

const ALL = "全サイトの読み取りと変更";

function install(byId: Record<string, string[] | Error>, reference = async () => [ALL]) {
  (globalThis as any).chrome = {
    management: {
      getPermissionWarningsByManifest: reference,
      getPermissionWarningsById: async (id: string) => {
        const warnings = byId[id]!;
        if (warnings instanceof Error) throw warnings;
        return warnings;
      },
    },
  };
}
const exts = (...ids: string[]) => ids.map((id) => makeExt({ id }));

describe("findAllSitesAccess", () => {
  it("matches Chrome's own localized all-sites warning", async () => {
    install({ a: ["別の警告", ALL], b: ["別の警告"], c: [] });
    expect(await findAllSitesAccess(exts("a", "b", "c"))).toEqual(
      new Map([["a", true], ["b", false], ["c", false]])
    );
  });

  it("leaves out extensions it cannot determine", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    install({ a: [ALL], gone: new Error("no such extension") });
    expect(await findAllSitesAccess(exts("a", "gone"))).toEqual(new Map([["a", true]]));
  });

  it("determines nothing without a usable reference warning", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    install({ a: [] }, async () => []);
    expect((await findAllSitesAccess(exts("a"))).size).toBe(0);
    install({ a: [] }, async () => { throw new Error("x"); });
    expect((await findAllSitesAccess(exts("a"))).size).toBe(0);
  });
});
