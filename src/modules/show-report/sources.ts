/**
 * Git-derived data for show-report (SR-01): package.json version at a given
 * ref, and commit-trailer-based cast attribution. Deliberately network-free
 * -- everything here reads from the local git history already on disk, so
 * `--check` (SR-02) never needs a network call. An optional `--refresh` path
 * that snapshots `gh pr list` data is out of SR-01's scope; `refs`/`href` are
 * populated instead from PR links already present in each epic's own
 * `**Report:**`-adjacent text (see plan-parser.ts), which needs no network
 * either.
 */

import { runGit } from "../git.js";

async function runGitTextOrNull(cwd: string, args: string[]): Promise<string | null> {
  try {
    const { stdout } = await runGit(cwd, args, { commandClass: "read" });
    return stdout.trim();
  } catch {
    return null;
  }
}

/**
 * True for a shallow clone (`--depth`). In one, getCloseCommit /
 * getVersionAtRef / getCast cannot see the history the version span and cast
 * derive from, so they silently omit those fields -- and a parity check then
 * reports the omission as "drift". Callers that gate on parity must treat a
 * shallow clone as "cannot verify", never as drifted. Found the hard way:
 * publish.yml's default fetch-depth: 1 checkout failed the golden test that
 * ci.yml's full-history checkout had just passed, and v0.34.3 never reached
 * npm because of it.
 */
export async function isShallowRepository(cwd: string): Promise<boolean> {
  const out = await runGitTextOrNull(cwd, ["rev-parse", "--is-shallow-repository"]);
  return out === "true";
}

/**
 * Resolves text from a plan (its `baseline:` field) to the full SHA of the
 * commit it names, or null when it names none. Plan front matter is
 * repository content, not trusted input: handed to `git show` or `git log` as
 * written, `baseline: --output=<path>` was read as an option and wrote files
 * wherever it pointed. Anything that could be read as an option is refused
 * here, `--end-of-options` backs that up, and every later git call receives
 * the 40-hex SHA this returns instead of the plan's own text.
 */
export async function resolveCommit(cwd: string, ref: string): Promise<string | null> {
  if (ref === "" || ref.startsWith("-")) return null;
  const sha = await runGitTextOrNull(cwd, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]);
  return sha !== null && /^[0-9a-f]{40,64}$/.test(sha) ? sha : null;
}

/** Reads `package.json`'s `version` field as it existed at `ref`, without touching the working tree. */
export async function getVersionAtRef(cwd: string, ref: string): Promise<string | null> {
  if (ref.startsWith("-")) return null;
  const content = await runGitTextOrNull(cwd, ["show", "--end-of-options", `${ref}:package.json`]);
  if (content === null) return null;
  try {
    const parsed: unknown = JSON.parse(content);
    const version = (parsed as { version?: unknown }).version;
    return typeof version === "string" ? version : null;
  } catch {
    return null;
  }
}

/**
 * The commit `main` stood at when a program's `completed` day ended: the most
 * recent commit whose COMMITTER date falls on or before that day, ignoring the
 * program's own report files. Without a `completed` date (a program still in
 * progress) the close is the most recent commit that touched anything else --
 * "as of now".
 *
 * Measured, not assumed, against both finished programs: Become Current's last
 * PLAN.md-touching commit on its completed day sat at 0.33.0, while two
 * version bumps landed later that same day without touching the plan -- the
 * human record and the hand ledger both say 0.33.2, and only a date-based
 * definition reproduces it (and Lessons Hardening's 0.34.1). Anchoring to
 * PLAN.md at all was the wrong idea: a finished plan gets edited again
 * (SR-01's own backfill did it), and a program's version moves on commits that
 * never touch it.
 *
 * Committer date, not author date, because it is the LANDING date: this repo
 * rebase-merges every PR, so it is the merge time and monotonic along the log,
 * while author dates are not (a PR authored at 03:19 can land above one
 * authored at 06:46). `%cs` renders it in the commit's own recorded offset,
 * so the calendar-day comparison gives the same answer on the operator's
 * machine and on a UTC runner, where a `--until=<instant>` filter would not.
 * Author date was tried for R-CLOSE and rejected: on upstream-intake-2026-09 it
 * moved a published report (cast 55 -> 56), because a commit authored on the
 * `completed:` day landed the next day. A rebase rewrites the committer date,
 * so a PR authored on the completion day and merged after midnight can still
 * make a report differ between its branch and main (PR #305's 56-vs-55 is
 * INFERRED to be that, not reproduced); that stays open in TODO.md.
 *
 * The generated outputs (`generatedOutputs`, repository-relative) are excluded
 * from the search in both branches: a commit that touched only them, a
 * regeneration, is never the close. For an in-progress program without that,
 * committing a regenerated report moved the close onto the very commit that
 * carried the report, whose own `Agent:` trailer the cast then counted, so a
 * freshly committed report was stale the instant it landed (TODO.md, "the
 * golden-parity gate has no notion of an in-progress program"). For a
 * completed program the exclusion changes which commit is the close but, today,
 * nothing in the report: getCast already ignores report-only commits and a
 * report-only commit never moves the version. It does NOT help a commit that
 * regenerates the report AND edits something else (that commit is still its own
 * close and joins the cast; PR #304's `b43df06` was one) -- the standing rule
 * that a regeneration is its own report-only commit is what makes it converge.
 * Anchoring on paths rather than on a recorded SHA survives this repo's
 * rebase-merges, which rewrite every SHA on the way to main.
 */
function excludeOutputs(generatedOutputs: string[]): string[] {
  return generatedOutputs.length === 0 ? [] : ["--", ".", ...generatedOutputs.map((p) => `:(exclude)${p}`)];
}

export async function getCloseCommit(
  cwd: string,
  completedDate?: string,
  generatedOutputs: string[] = [],
): Promise<string | null> {
  if (!completedDate) {
    const args =
      generatedOutputs.length === 0
        ? ["rev-parse", "HEAD"]
        : ["log", "-1", "--format=%H", "HEAD", ...excludeOutputs(generatedOutputs)];
    const head = await runGitTextOrNull(cwd, args);
    return head === null || head === "" ? null : head;
  }
  const log = await runGitTextOrNull(cwd, ["log", "--format=%H%x09%cs", "HEAD", ...excludeOutputs(generatedOutputs)]);
  if (log === null || log === "") return null;
  for (const line of log.split("\n")) {
    const [sha, landed] = line.split("\t");
    if (sha && landed && landed <= completedDate) return sha;
  }
  return null;
}

/**
 * Cast list for the `fromRef..toRef` commit range: one entry per distinct
 * contributor name, counted by commits. Name resolution prefers a commit's
 * `Persona:` trailer (a roster identity) and falls back to its `Agent:`
 * trailer (a runtime/tool name) when no persona was assigned that commit;
 * a commit with neither trailer (ordinary human commits) is not counted --
 * this list is specifically the self-reported AI cast, per the schema's
 * `source: "commit-trailer"` / "self-reported" note, not full authorship.
 *
 * `generatedOutputs` (repository-relative) are the program's own report
 * files: a commit that touched nothing but them -- a regeneration -- is not
 * part of the cast at all, whatever trailer it carries. Anchoring only the
 * close (getCloseCommit) was not enough: it kept a regeneration from counting
 * itself while it was the tip, but the moment real content landed after it,
 * the earlier regeneration fell inside `fromRef..toRef` and was counted after
 * all -- caught by the regression in test/report-cli.test.ts.
 */
export async function getCast(
  cwd: string,
  fromRef: string,
  toRef: string,
  generatedOutputs: string[] = [],
): Promise<Map<string, number>> {
  const ETX = "\x03";
  if (fromRef.startsWith("-") || toRef.startsWith("-")) return new Map();
  const log = await runGitTextOrNull(cwd, [
    "log",
    "--no-merges",
    `--format=%B${ETX}`,
    "--end-of-options",
    `${fromRef}..${toRef}`,
    ...(generatedOutputs.length > 0
      ? ["--", ".", ...generatedOutputs.map((p) => `:(exclude)${p}`)]
      : []),
  ]);
  const cast = new Map<string, number>();
  if (log === null || log === "") return cast;

  for (const body of log.split(ETX)) {
    const personaMatch = /^Persona:\s*(.+)$/m.exec(body);
    const agentMatch = /^Agent:\s*(.+)$/m.exec(body);
    const name = personaMatch?.[1]?.trim() || agentMatch?.[1]?.trim();
    if (!name) continue;
    cast.set(name, (cast.get(name) ?? 0) + 1);
  }
  return cast;
}
