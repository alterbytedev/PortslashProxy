import { describe, expect, it } from "vitest";
import { compareVersions, findSecrets, isBreaking, makeReport, missingNodeRelease, toLevel } from "../../scripts/security-audit.mjs";

describe("security audit", () => {
  it("never takes an unknown severity for harmless", () => {
    expect([toLevel("CRITICAL"), toLevel("moderate"), toLevel(undefined)]).toEqual(["critical", "medium", "medium"]);
  });

  it("finds a newer security release of the same Node.js line only", () => {
    const releases = [{ version: "v26.0.0", security: true }, { version: "v24.9.0", security: false }, { version: "v24.8.0", security: true }];
    expect(missingNodeRelease(releases, "24.7.0")).toBe("v24.8.0");
    expect(missingNodeRelease(releases, "24.8.0")).toBeNull();
    expect(compareVersions("10.0.0", "9.9.9")).toBeGreaterThan(0);
  });

  it("calls a step of a 0.x package breaking", () => {
    expect([isBreaking("0.41.1", "0.45.0"), isBreaking("5.1.0", "5.2.0"), isBreaking("5.1.0", "6.0.0")]).toEqual([true, false, true]);
  });

  it("names the kind of a secret, and lets local defaults pass", () => {
    expect(findSecrets(`key = "sk_live_${"a".repeat(24)}"`)).toEqual(["Stripe live key"]);
    expect(findSecrets('DATABASE_URL="postgresql://postgres:postgres@localhost:5432/app"')).toEqual([]);
  });

  it("sorts from critical down and says what was not checked", () => {
    const finding = (level: string) => ({ level, title: `a ${level} one`, where: "a|b", fix: "x", source: "y" });
    const report = makeReport({ date: "d", commit: "c", findings: [finding("low"), finding("critical")], upgrades: [], checked: [], skipped: ["npm audit: offline"] });
    expect(report.indexOf("a critical one")).toBeLessThan(report.indexOf("a low one"));
    expect(report).toContain("npm audit: offline");
    expect(report).toContain("a\\|b");
  });
});
