/**
 * `spell security review check`: the only reader of a reviewing model's answer (architecture D3 and D6
 * of features/security-review-enforcement). The answer is model output written under the influence of an
 * untrusted pull request, so nothing of it is ever printed. What leaves this module is a verdict, a scope
 * and four counts, each from a fixed list or computed here, and a SARIF file whose text has been cleaned.
 * Validated private observations can be saved separately for the same local review run.
 */
import { categories, reviewEvidence, severities } from "./security-report-model.js";
import { gzipSync } from "node:zlib";

export { severities };
type Severity = typeof severities[number];
const verdicts = ["pass", "fail", "incomplete"] as const;
const scopes = ["focused", "full"] as const;

export const limits = { answerBytes: 1_000_000, findings: 50, path: 400, line: 1_000_000, title: 120, detail: 600 };

export interface Finding { severity: Severity; path: string; line: number; title: string; detail: string }
export interface Checked {
  verdict: typeof verdicts[number];
  scope: typeof scopes[number];
  counts: Record<Severity, number>;
  findings: Finding[];
}

/** A refusal. Its message is one line and quotes nothing from the answer. */
export class AnswerRefused extends Error {}
const refuse = (reason: string): never => { throw new AnswerRefused(reason); };

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function keys(value: Record<string, unknown>, expected: readonly string[], where: string) {
  const found = Object.keys(value);
  if (found.length !== expected.length || expected.some(key => !Object.hasOwn(value, key))) refuse("unexpected or missing key in " + where);
}

/**
 * Leaves letters, digits, spaces and plain punctuation. Links are replaced, and every character that
 * could form markup, a mention, an issue reference, a workflow command or a control sequence is dropped.
 */
export function clean(text: string, limit: number): string {
  const plain = text.normalize("NFKC")
    .replace(/\b[a-z][a-z0-9+.-]{0,15}:\/\/\S*/gi, " (link removed) ")
    .replace(/\bwww\.\S+/gi, " (link removed) ")
    .replace(/[^\p{L}\p{N} .,;:'"()\-/?%+=]/gu, " ")
    .replace(/:{2,}/g, ":")
    .replace(/ {2,}/g, " ")
    .trim();
  return [...plain].slice(0, limit).join("").trim();
}

/** A path inside the repository, with forward slashes, or a refusal. `root` is where the pull request was checked out. */
function relativePath(value: unknown, root?: string): string {
  if (typeof value !== "string" || !value || value.length > limits.path) return refuse("invalid value: path");
  let path = value;
  const base = root?.replace(/\/+$/, "");
  if (base && path.startsWith(base + "/")) path = path.slice(base.length + 1);
  path = path.replace(/^(?:\.\/)+/, "");
  const parts = path.split("/");
  // eslint-disable-next-line no-control-regex -- control characters are exactly what must be refused here.
  if (path.startsWith("/") || /[\\:\u0000-\u001F\u007F\uFFFD]/.test(path)
    || parts.some(part => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) {
    return refuse("a finding's path leaves the repository or is not a plain relative path");
  }
  return path;
}

/** Validates a model's answer strictly, cleans its text and recomputes the counts. Throws AnswerRefused. */
export function checkAnswer(text: string, root?: string): Checked {
  return parseAnswer(text, root).checked;
}

// Hosted jobs have no protected local handoff. Require status codes, never private notes.
function hostedGap(value: unknown, base: string, head: string | undefined, findings: number) {
  if (!isObject(value) || value.base !== base || value.head !== head || !isObject(value.checks)
    || !/^[a-f0-9]{40}$/.test(base) || !head) return refuse("missing or mismatched hosted evidence");
  keys(value, ["base", "head", "checks"], "hosted coverage");
  keys(value.checks, categories, "hosted checks");
  const statuses = Object.values(value.checks);
  if (statuses.some(s => s !== "pass" && s !== "fail" && s !== "incomplete" && s !== "n/a")
    || (statuses.includes("fail") && !findings)) return refuse("invalid hosted checks");
  return statuses.includes("incomplete");
}

function parseAnswer(text: string, root?: string, hostedBase?: string, head?: string) {
  if (!text.trim()) refuse("the answer is empty");
  if (Buffer.byteLength(text) > limits.answerBytes) refuse("the answer is too large");
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    return refuse("the answer is not valid JSON");
  }
  if (!isObject(answer)) return refuse("the answer is not a JSON object");
  // Old installed prompts emit the four original fields. The current contract requires evidence.
  const detailed = Object.hasOwn(answer, "evidence");
  const fields = hostedBase !== undefined ? ["coverage"] : detailed ? ["evidence"] : [];
  keys(answer, ["verdict", "scope", "counts", "findings", ...fields], "the answer");
  const stated = verdicts.find(item => item === answer.verdict) ?? refuse("invalid value: verdict");
  const scope = scopes.find(item => item === answer.scope) ?? refuse("invalid value: scope");
  // The stated counts are checked for shape and then ignored: the counts are computed from the findings.
  if (!isObject(answer.counts)) return refuse("invalid value: counts");
  keys(answer.counts, severities, "counts");
  for (const name of severities) {
    const value = answer.counts[name];
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > limits.findings) refuse("invalid value: counts");
  }
  if (!Array.isArray(answer.findings) || answer.findings.length > limits.findings) return refuse("invalid value: findings");
  const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const findings = answer.findings.map((item: unknown): Finding => {
    if (!isObject(item)) return refuse("invalid value: findings");
    keys(item, ["severity", "path", "line", "title", "detail"], "a finding");
    const severity = severities.find(name => name === item.severity) ?? refuse("invalid value: severity");
    const line = Number.isInteger(item.line) && (item.line as number) >= 1 && (item.line as number) <= limits.line
      ? item.line as number : refuse("invalid value: line");
    if (typeof item.title !== "string" || typeof item.detail !== "string") return refuse("invalid value: finding text");
    const title = clean(item.title, limits.title);
    const detail = clean(item.detail, limits.detail);
    if (!title || !detail) return refuse("a finding has no text left after cleaning");
    counts[severity] += 1;
    return { severity, path: relativePath(item.path, root), line, title, detail };
  });
  // The review spell's rule: a pass has no critical or high finding. A stated pass that has one is a fail.
  const verdict = stated === "pass" && counts.critical + counts.high > 0 ? "fail" : stated;
  const checked: Checked = { verdict, scope, counts, findings };
  if (hostedBase !== undefined && hostedGap(answer.coverage, hostedBase, head, findings.length)
    && checked.verdict === "pass") checked.verdict = "incomplete";
  if (!detailed) return { checked };
  try {
    const evidence = reviewEvidence(answer.evidence, checked);
    if (evidence.gap && checked.verdict === "pass") checked.verdict = "incomplete";
    return { checked, evidence };
  } catch {
    return refuse("invalid private evidence");
  }
}

const levels: Record<Severity, { level: string; score: string }> = {
  critical: { level: "error", score: "9.5" },
  high: { level: "error", score: "8.0" },
  medium: { level: "warning", score: "5.0" },
  low: { level: "note", score: "2.0" },
};
export const sarifTool = "arcane-security-review";

/** The findings as SARIF 2.1.0. One rule per severity, so no model text becomes a rule name. */
export function toSarif(findings: Finding[]): string {
  return JSON.stringify({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: { driver: {
        name: sarifTool,
        rules: severities.map(name => ({
          id: sarifTool + "/" + name,
          shortDescription: { text: "Security review finding (" + name + ")" },
          defaultConfiguration: { level: levels[name].level },
          properties: { "security-severity": levels[name].score },
        })),
      } },
      results: findings.map(finding => ({
        ruleId: sarifTool + "/" + finding.severity,
        level: levels[finding.severity].level,
        message: { text: finding.title + ". " + finding.detail },
        locations: [{ physicalLocation: {
          artifactLocation: { uri: finding.path },
          region: { startLine: finding.line },
        } }],
      })),
    }],
  }, null, 2) + "\n";
}

/** The body GitHub's code scanning upload expects for one commit and ref. Sending it is the workflow's step. */
export function uploadBody(sarif: string, commit: string, ref: string): string {
  if (!/^[0-9a-f]{40}$/.test(commit)) refuse("invalid value: commit");
  if (!/^refs\/(?:heads\/[A-Za-z0-9._/-]{1,200}|pull\/[1-9]\d{0,9}\/(?:head|merge))$/.test(ref) || ref.includes("..")) refuse("invalid value: ref");
  return JSON.stringify({ commit_sha: commit, ref, sarif: gzipSync(sarif).toString("base64"), tool_name: sarifTool }) + "\n";
}

/** The six values in the `name=value` form a workflow appends to its job outputs. Every value is from a fixed list or a number. */
export function outputLines(checked: Checked): string {
  const lines = ["verdict=" + checked.verdict, "scope=" + checked.scope, ...severities.map(name => name + "=" + checked.counts[name])];
  if (!lines.every(line => /^(?:verdict=(?:pass|fail|incomplete)|scope=(?:focused|full)|(?:critical|high|medium|low)=\d{1,2})$/.test(line))) {
    return refuse("a value did not match its pattern");
  }
  return lines.join("\n") + "\n";
}

export interface CheckOptions { base?: string; binding?: string; reviewer?: string; answer: string; sarifOut: string; root?: string; commit?: string; ref?: string; uploadOut?: string }

/**
 * Reads the answer file, checks it and writes the SARIF file, plus the upload body when a commit, a ref and
 * an output path are all given. Returns the lines to print. Writes nothing when the answer is refused.
 */
export async function runCheck(options: CheckOptions): Promise<string> {
  const { readFile, writeFile } = await import("node:fs/promises");
  const paired = options.binding !== undefined || options.reviewer !== undefined;
  if (paired && (!options.binding || !options.reviewer)) refuse("--binding and --reviewer go together");
  const upload = [options.commit, options.ref, options.uploadOut].filter(value => value !== undefined).length;
  if (upload !== 0 && upload !== 3) refuse("--commit, --ref and --upload-out go together");
  const text = paired
    ? await (await import("./security-report-store.js")).readProtectedText(process.cwd(), options.answer, limits.answerBytes)
      .catch(() => refuse("the protected answer could not be read"))
    : await readFile(options.answer, "utf8").catch(() => refuse("the answer file could not be read"));
  const { checked, evidence } = parseAnswer(text, options.root, paired ? undefined : options.base, options.commit);
  if (paired && options.base !== undefined && (!options.commit || !evidence || options.base !== evidence.base)) {
    refuse("missing review evidence or mismatched target");
  }
  if (paired && !evidence) refuse("the current local review requires evidence");
  if (options.commit && evidence && options.commit !== evidence.head) refuse("reviewed head does not match --commit");
  // Verify the caller's run and both answered revisions before issuing any result. Rendering
  // and saving the private report remain separate from that check.
  const sarif = toSarif(checked.findings);
  const body = upload ? uploadBody(sarif, options.commit!, options.ref!) : null;
  const lines = outputLines(checked);
  let handoff;
  if (options.binding && options.reviewer && evidence) {
    const { prepareReviewEvidence } = await import("../commands/security-report.js");
    const reserve = await prepareReviewEvidence(process.cwd(), options.binding, options.reviewer, evidence)
      .catch(() => refuse("cannot match this review to the protected scan and revisions"));
    handoff = await reserve().catch((error: NodeJS.ErrnoException) => {
      if (error.code === "EEXIST") return refuse("review reference already in use");
      console.error("Private evidence unavailable. Check protected storage.");
    });
  } else if (evidence && !process.env.CI) {
    console.error("Private evidence was checked but not saved. Supply --binding and --reviewer for local recording.");
  }
  try {
    await writeFile(options.sarifOut, sarif, { mode: 0o600 }).catch(() => refuse("the SARIF file could not be written"));
    if (body) await writeFile(options.uploadOut!, body, { mode: 0o600 }).catch(() => refuse("the upload file could not be written"));
    if (handoff) {
      try {
        await handoff.publish();
        handoff = undefined;
      } catch {
        console.error("Private evidence unavailable. Check protected storage.");
      }
    }
  } finally {
    if (handoff) await handoff.cancel().catch(() => console.error("Private evidence cleanup failed."));
  }
  return lines;
}
