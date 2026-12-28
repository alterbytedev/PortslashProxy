import { globSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { dashboardNav } from "@/config/nav";

const items = dashboardNav.flatMap((section) => section.items);
const menuPages = items.filter((item) => item.href.startsWith("/dashboard"));
const pages = globSync("src/app/dashboard/**/page.tsx").map((file) => ({
  route: `/${dirname(file).replaceAll("\\", "/").slice("src/app/".length)}`,
  source: readFileSync(file, "utf8"),
}));

describe("dashboard pages", () => {
  it("are all found", () => {
    expect(pages.length).toBeGreaterThan(4);
  });

  it.each(pages)("$route checks access", ({ route, source }) => {
    const address = /await requirePageAccess\(\s*"([^"]+)"/.exec(source)?.[1];
    const menuPage = menuPages
      .filter(({ href }) => route === href || (href !== "/dashboard" && route.startsWith(`${href}/`)))
      .sort((a, b) => b.href.length - a.href.length)[0];
    expect(menuPage, `add ${route} to src/config/nav.ts`).toBeDefined();
    expect(address, `start the page with requirePageAccess("${menuPage?.href}")`).toBe(menuPage?.href);
  });

  it("have a permission and exist", () => {
    for (const { href, permission } of menuPages) {
      expect(permission, href).toMatch(/^[a-z][a-z-]*:[a-z][a-z-]*$/);
      expect(pages.map(({ route }) => route)).toContain(href);
    }
  });

  it("belong to the platform when they are under /dashboard/platform", () => {
    for (const { href, platform } of menuPages) {
      expect(platform ?? false, href).toBe(href.startsWith("/dashboard/platform/"));
    }
  });
});
