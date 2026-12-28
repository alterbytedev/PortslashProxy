import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * What a test can see of "spec first", see docs/ai/features.md. It runs with `npm run check`, so it holds
 * also when a person or an AI agent did not read the rules. Do not add to the two lists to get past it.
 */
const TABLES_BEFORE_THE_RULE = new Set(
  "User Session Account Verification SiteConfig RateLimit ErrorIssue ErrorEvent Notification TwoFactor Passkey".split(" ")
);
const SPECS_BEFORE_THE_RULE = new Set(
  "notifications single-sign-on text-editor".split(" ")
);

const specs = globSync("docs/specs/*/SPEC.md")
  .map((path) => path.replaceAll("\\", "/"))
  .map((path) => ({ slug: path.split("/")[2], text: readFileSync(path, "utf8") }))
  .filter(({ slug }) => slug !== "_template");

const line = (text: string, label: string) => new RegExp(`^- \\*\\*${label}:\\*\\*(.*)$`, "m").exec(text)?.[1].trim() ?? "";

/** Tables of the schema that no spec names, in backticks, on its "Data" line. */
function tablesWithoutSpec(tables: string[], texts: string[]) {
  const data = texts.map((text) => line(text, "Data")).join("\n");
  return tables.filter((table) => !TABLES_BEFORE_THE_RULE.has(table) && !data.includes(`\`${table}\``));
}

/** The "Start" line: which screen or part that is here already it grows from. */
const startProblem = (start: string) => (start.length > 10 && !start.startsWith("<!--") ? "" : 'Start: name the page or part to copy from, or "new, because ..."');

function problems(text: string) {
  return [
    ...(text.includes("<!--") ? ["Fill in every part, and take the comments out"] : []),
    ...(/^\| AC-\d+ \|/m.test(text) ? [] : ["Add at least one AC- row: how can someone tell that it works?"]),
    startProblem(line(text, "Start")),
  ].filter(Boolean);
}

describe("specs", () => {
  it("every new table has a spec", () => {
    const tables = [...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm)].map(([, name]) => name);
    expect(
      tablesWithoutSpec(tables, specs.map(({ text }) => text)),
      'A new table needs a spec: run `npm run generate:spec <slug>`, fill it in, and name the table between backticks on its "Data" line'
    ).toEqual([]);
  });

  it("every new spec is complete", () => {
    const incomplete = specs
      .filter(({ slug }) => !SPECS_BEFORE_THE_RULE.has(slug))
      .flatMap(({ slug, text }) => problems(text).map((problem) => `docs/specs/${slug}/SPEC.md: ${problem}`));
    expect(incomplete).toEqual([]);
  });

  const filled = [
    "- **Data:** new model `Invoice`",
    "- **Start:** from the list at `src/app/dashboard/platform/users`",
    "| AC-1 | An operator adds an invoice |",
  ].join("\n");

  it("sees what is missing", () => {
    expect(problems(filled)).toEqual([]);
    expect(problems(readFileSync("docs/specs/_template/SPEC.md", "utf8"))).toHaveLength(2);
    expect(problems(filled.replace(/from the.*/, ""))).toEqual([expect.stringContaining("Start:")]);
    expect(tablesWithoutSpec(["User", "Invoice"], [filled])).toEqual([]);
    expect(tablesWithoutSpec(["InvoiceLine"], [filled])).toEqual(["InvoiceLine"]);
  });
});
