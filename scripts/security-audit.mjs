/**
 * Collects what a machine can see about security: `npm run security:audit`. The skill `security-audit`
 * reads the result, judges it, reads the code and writes the report.
 *
 *   npm run security:audit                              packages, Node.js, secrets
 *   npm run security:audit -- --deep                    also gitleaks and Semgrep, through Docker
 *   npm run security:audit -- --url https://your.site   also the headers of your own site
 *
 * It changes nothing and installs nothing in the app. Names and versions of packages go to the npm registry,
 * osv.dev and pypi.org; no code leaves this computer. A check that could not run is listed, never left out.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LEVELS = ["critical", "high", "medium", "low", "info"];
const GITLEAKS = "ghcr.io/gitleaks/gitleaks:v8.28.0";
const SEMGREP = "semgrep/semgrep:1.139.0";

/** The words of npm, GitHub and Semgrep as one of ours. Unknown is "medium": someone has to look. */
export function toLevel(word) {
  const level = String(word ?? "").toLowerCase();
  if (level === "moderate" || level === "warning") return "medium";
  if (level === "error") return "high";
  return LEVELS.includes(level) ? level : "medium";
}

export const sortFindings = (findings) => [...findings].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.title.localeCompare(b.title));

/** Positive when `a` is newer than `b`. */
export function compareVersions(a, b) {
  const parts = (version) => String(version).replace(/^v/, "").split(/[.-]/).slice(0, 3).map(Number);
  const [x, y] = [parts(a), parts(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** A step that may break code: another first number, or another second one while the first is 0. */
export function isBreaking(current, latest) {
  const [a, b] = [current.split("."), latest.split(".")];
  return a[0] !== b[0] || (a[0] === "0" && a[1] !== b[1]);
}

/** The newest security release of this major line that is newer than `current`, or null. */
export function missingNodeRelease(releases, current) {
  const major = (version) => String(version).replace(/^v/, "").split(".")[0];
  const newer = releases.filter((one) => one.security && major(one.version) === major(current) && compareVersions(one.version, current) > 0);
  return newer.sort((a, b) => compareVersions(b.version, a.version))[0]?.version ?? null;
}

const SECRETS = [
  ["private key", /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----\s*\n[A-Za-z0-9+/=]{40}/],
  ["Stripe live key", /\b[sr]k_live_[A-Za-z0-9]{20,}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36}\b/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["password in a database address", /postgres(ql)?:\/\/[^:\s"']+:(?!postgres@|password@|\$)[^@\s"']{8,}@(?!localhost|127\.|db[:/])/],
];

/** The kinds of secret in a text. Never the secret itself: the report must not spread it. */
export const findSecrets = (text) => SECRETS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);

const findings = [];
const upgrades = [];
const checked = [];
const skipped = [];
const add = (level, title, where, fix, source) => findings.push({ level, title, where, fix, source });

async function check(name, run) {
  try {
    await run();
    checked.push(name);
  } catch (error) {
    skipped.push(`${name}: ${String(error.message ?? error).split("\n")[0].slice(0, 200)}`);
  }
}

async function getJson(url, body) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(30_000), ...(body && { method: "POST", body: JSON.stringify(body) }) });
  if (!answer.ok) throw new Error(`${new URL(url).host} answered ${answer.status}`);
  return answer.json();
}

/** The output of a command that may end with a number above 0, such as `npm audit`. */
function readJson(command, args) {
  const { stdout, stderr, error } = spawnSync(command, args, { encoding: "utf8", maxBuffer: 1e8 });
  if (error || !stdout?.trim()) throw new Error(error?.message ?? stderr ?? "no answer");
  return JSON.parse(stdout);
}

const readPackage = () => JSON.parse(readFileSync("package.json", "utf8"));

async function checkNode() {
  const wanted = readFileSync(".nvmrc", "utf8").trim();
  const current = process.versions.node;
  if (current.split(".")[0] !== wanted.split(".")[0]) add("medium", `Node.js ${current} runs here, the app is made for ${wanted}`, ".nvmrc", `Use Node.js ${wanted}`, "node");
  const missing = missingNodeRelease(await getJson("https://nodejs.org/dist/index.json"), current);
  if (missing) add("high", `Node.js ${current} misses a security release`, "this computer", `Update to ${missing} or newer, here and where the site runs`, "nodejs.org");
}

async function checkAudit() {
  const report = readJson("npm", ["audit", "--json"]);
  if (!report.vulnerabilities) throw new Error(report.message ?? "no answer");
  for (const { via, name, fixAvailable } of Object.values(report.vulnerabilities)) {
    for (const entry of via.filter((one) => typeof one !== "string")) {
      add(toLevel(entry.severity), `${name}: ${entry.title}`, `${name} ${entry.range}`, fixAvailable ? "npm audit fix, or update the package" : "No fix yet: see if it can happen here", entry.url);
    }
  }
}

/** Pinned packages of the Python service. */
function readPython() {
  const path = "services/automation/requirements.txt";
  if (!existsSync(path)) return [];
  const lines = [path, "services/automation/requirements-dev.txt"].filter(existsSync).flatMap((file) => readFileSync(file, "utf8").split("\n"));
  return lines.flatMap((line) => {
    const match = /^([\w.-]+)(\[[^\]]*\])?==([\w.]+)/.exec(line.trim());
    return match ? [{ name: match[1], version: match[3], ecosystem: "PyPI" }] : [];
  });
}

/** A second database next to npm audit, which also knows Python. */
async function checkOsv() {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const npm = Object.entries(lock.packages ?? {}).flatMap(([path, { version }]) =>
    path && version ? [{ name: path.split("node_modules/").pop(), version, ecosystem: "npm" }] : []
  );
  const all = [...npm, ...readPython()];
  const known = new Set(findings.map(({ source }) => source.split("/").pop()));
  for (let start = 0; start < all.length; start += 500) {
    const part = all.slice(start, start + 500);
    const { results } = await getJson("https://api.osv.dev/v1/querybatch", { queries: part.map(({ name, version, ecosystem }) => ({ package: { name, ecosystem }, version })) });
    for (const [index, result] of results.entries()) {
      for (const { id } of result.vulns ?? []) {
        if (known.has(id)) continue;
        const detail = await getJson(`https://api.osv.dev/v1/vulns/${id}`);
        if (detail.withdrawn || (detail.aliases ?? []).some((alias) => known.has(alias))) continue;
        const { name, version } = part[index];
        add(toLevel(detail.database_specific?.severity), `${name}: ${detail.summary ?? id}`, `${name} ${version}`, "Update the package, see the advisory", `https://osv.dev/${id}`);
      }
    }
  }
}

async function checkOutdated() {
  const { dependencies = {}, devDependencies = {} } = readPackage();
  const report = readJson("npm", ["outdated", "--json"]);
  for (const [name, entry] of Object.entries(report)) {
    const { current, wanted, latest } = Array.isArray(entry) ? entry[0] : entry;
    if (!current || compareVersions(latest, current) <= 0 || !(name in dependencies || name in devDependencies)) continue;
    const major = isBreaking(current, latest);
    upgrades.push({ name, current, wanted, latest, kind: major ? "major: read the changes first" : "safe to try", used: name in dependencies ? "app" : "tools" });
  }
  for (const { name, version } of readPython()) {
    const latest = (await getJson(`https://pypi.org/pypi/${name}/json`)).info.version;
    if (compareVersions(latest, version) > 0) upgrades.push({ name, current: version, wanted: version, latest, kind: "pinned: change requirements", used: "Python" });
  }
}

const tracked = () => execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1e8 }).split("\n").filter(Boolean);

async function checkSecrets() {
  for (const path of tracked()) {
    if (path === "package-lock.json" || path.startsWith("tests/") || !existsSync(path) || statSync(path).size > 500_000) continue;
    for (const kind of findSecrets(readFileSync(path, "utf8"))) add("high", `Looks like a ${kind}`, path, "Remove it, and make a new one: git keeps the old one", "secrets");
  }
}

/** Runs a container that can only read this folder. Right after Docker was installed, `sg` is needed. */
function runContainer(args) {
  const all = ["run", "--rm", "-v", `${process.cwd()}:/src:ro`, ...args];
  const direct = spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
  const quote = (word) => `'${word.replaceAll("'", "'\\''")}'`;
  const result = direct
    ? spawnSync("docker", all, { encoding: "utf8", maxBuffer: 1e8 })
    : spawnSync("sg", ["docker", "-c", ["docker", ...all].map(quote).join(" ")], { encoding: "utf8", maxBuffer: 1e8 });
  if (result.error || !result.stdout?.trim()) throw new Error(result.error?.message ?? result.stderr.trim().split("\n").pop());
  return JSON.parse(result.stdout);
}

async function checkHistory() {
  // Exits with 1 when it finds something: the report is still there.
  const leaks = runContainer(["--network", "none", GITLEAKS, "git", "/src", "--redact", "--no-banner", "--log-level", "error", "--report-format", "json", "--report-path", "-"]);
  // One line per file: the same value shows up in many commits and lines. A guess, so "medium" until it is judged.
  for (const [file, hits] of Map.groupBy(leaks, (leak) => leak.File)) {
    const commits = [...new Set(hits.map(({ Commit }) => Commit.slice(0, 8)))].join(", ");
    add("medium", `${hits.length} possible secret(s) in the history`, `${file} (${commits})`, "Real and still valid? Make a new one. Only for development? Say so in the report", "gitleaks");
  }
}

async function checkCode() {
  const report = runContainer(["-w", "/src", SEMGREP, "semgrep", "scan", "--metrics=off", "--quiet", "--json", "--config", "p/typescript", "--config", "p/react", "--config", "p/nextjs", "--config", "p/python", "src", "scripts", "services", "prisma"]);
  if (!report.paths.scanned.length || report.errors.length) throw new Error(`Semgrep could not read everything: ${report.errors[0]?.message ?? "no files"}`);
  for (const { check_id, path, start, extra } of report.results) add(toLevel(extra.severity), check_id.split(".").pop(), `${path}:${start.line}`, "Read the code: a scanner is often wrong", "semgrep");
}

const HEADERS = ["content-security-policy", "strict-transport-security", "x-content-type-options", "referrer-policy"];

async function checkSite(url) {
  const answer = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (new URL(answer.url).protocol !== "https:") add("high", "The site answers without https", url, "Turn on https", "headers");
  for (const header of HEADERS.filter((name) => !answer.headers.has(name))) add("medium", `The header ${header} is missing`, url, "Set it in next.config.ts or the web server", "headers");
  for (const cookie of answer.headers.getSetCookie()) {
    if (!/;\s*secure/i.test(cookie)) add("low", `The cookie ${cookie.split("=")[0]} has no Secure`, url, "Set Secure", "headers");
  }
}

const cell = (text) => String(text).replaceAll("|", "\\|").replaceAll("\n", " ");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${" --- |".repeat(head.length)}`, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)].join("\n");

export function makeReport({ date, commit, findings, upgrades, checked, skipped }) {
  const counts = LEVELS.map((level) => `${findings.filter((one) => one.level === level).length} ${level}`).join(", ");
  return [
    `# Security scan ${date} (${commit})`,
    "What a machine found. It is not judged yet: the skill `security-audit` does that.",
    `## Findings: ${counts}`,
    findings.length ? table(["Level", "What", "Where", "Fix", "Source"], sortFindings(findings).map((one) => [one.level, one.title, one.where, one.fix, one.source])) : "Nothing found by the checks below.",
    "## Upgrades",
    upgrades.length ? table(["Package", "Now", "Within range", "Newest", "Kind", "Used by"], upgrades.map((one) => [one.name, one.current, one.wanted, one.latest, one.kind, one.used])) : "Nothing to upgrade, or not checked.",
    "## Checked",
    checked.map((name) => `- ${name}`).join("\n") || "- nothing",
    "## NOT checked",
    skipped.map((name) => `- ${name}`).join("\n") || "- all that was asked for ran",
  ].join("\n\n");
}

async function main(args) {
  const url = args.includes("--url") ? args[args.indexOf("--url") + 1] : null;
  await check("Node.js version", checkNode);
  await check("npm audit", checkAudit);
  await check("osv.dev (npm and Python)", checkOsv);
  await check("Old packages", checkOutdated);
  await check("Secrets in the files", checkSecrets);
  if (args.includes("--deep")) {
    await check("gitleaks (secrets in the history)", checkHistory);
    await check("Semgrep (patterns in the code)", checkCode);
  } else skipped.push("gitleaks and Semgrep: add --deep");
  if (url) await check(`Headers of ${url}`, () => checkSite(url));
  else skipped.push("Headers of the live site: add --url https://your.site");

  const date = new Date().toISOString().slice(0, 10);
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  mkdirSync("security-reports", { recursive: true });
  const path = `security-reports/${date}-scan.md`;
  writeFileSync(path, `${makeReport({ date, commit, findings, upgrades, checked, skipped })}\n`);
  console.log(`${LEVELS.map((level) => `${findings.filter((one) => one.level === level).length} ${level}`).join(", ")}; ${upgrades.length} upgrades. Not checked: ${skipped.length}.\nRead ${path}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
