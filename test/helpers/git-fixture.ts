import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export { createFixtureDir, removeFixtureDir } from "./fixture-dir.js";

// Deliberately the literal POSIX path, not `node:os`'s `devNull` -- Git for
// Windows' MSYS path-translation layer has special-cased handling for
// "/dev/null" specifically and maps it to the real Windows NUL device
// correctly. `os.devNull` on win32 returns the raw NT device path
// (`\\.\nul`), which MSYS's automatic backslash-to-forward-slash conversion
// mangles into the invalid `//./nul` once it round-trips through an env var
// into git.exe -- confirmed by this fix's own test run before this comment
// was written. "/dev/null" is the portable choice across every platform git
// itself runs on, including Windows.
const GIT_NULL_CONFIG = "/dev/null";

/**
 * The one config file fixture git reads, as its system tier: it turns
 * automatic maintenance off (`maintenance.auto`; `gc.auto` and
 * `receive.autogc` for git old enough to run `git gc --auto` there instead).
 *
 * `git commit`, `git fetch` and -- on the receiving side of a `git push` --
 * `git receive-pack` each finish by starting `git maintenance run --auto
 * --detach`, which carries on in the background after the command returned.
 * Git 2.55 estimates a repository's loose objects as 256 times the files in
 * `objects/17` and repacks above 256, so a fixture whose pinned commit puts
 * two objects in that one directory gets a background `git repack -d` that
 * deletes loose objects under whatever the fixture runs next. The self-hosted
 * state fixture is such a repository: its `git clone` of the bare upstream
 * died with "failed to copy file to '.../objects/e6/2fb1...': No such file
 * or directory" on the Intel Mac runner (pull requests 575 and 579,
 * 2026-12-26). A fixture has no use for background maintenance, so none runs.
 *
 * It has to be a config file, not `-c` or GIT_CONFIG_COUNT: git clears those
 * from the environment of the `receive-pack` it spawns for a push, and that
 * process is the one that starts maintenance in the upstream. System rather
 * than global, so `git config --global` in a fixture still has nowhere to
 * write.
 */
const FIXTURE_SYSTEM_CONFIG = fileURLToPath(new URL("./fixture.gitconfig", import.meta.url));

/**
 * EF-34: git exports repository-context environment variables (GIT_DIR, and
 * situationally GIT_INDEX_FILE, GIT_WORK_TREE, GIT_PREFIX) to hook subprocesses.
 * A fixture `git` call spawned with only `cwd` set inherits these from the
 * parent process, so `cwd` resolution gets overridden and the fixture's git
 * commands operate on the REAL repository instead of its own temp directory --
 * confirmed to fire from inside a pre-commit hook, landing stray "test: seed …"
 * commits on real branches and flipping shared `.git/config` (core.bare,
 * identity) fleet-wide across every linked worktree. See
 * docs/intake/batch-001/EF-34.md.
 *
 * This module is the ONLY place fixture tests should spawn `git`. It builds a
 * hermetic environment (every GIT_* var stripped, global/system config pointed
 * at the null device) and, for `init`, verifies the resulting repository
 * actually lives inside the fixture directory before returning -- converting
 * any future leak into an immediate, loud test failure instead of silent
 * corruption of whatever repository invoked the test run.
 */

/**
 * The only GIT_* variables a fixture may set. They pin a commit's timestamps
 * for date-sensitive tests (show-report's "version at close" resolves by
 * committer date) and cannot redirect repository context -- the EF-34 leak
 * class this module exists to shut out -- so admitting exactly these two
 * after the blanket strip keeps the tripwire's guarantee intact.
 */
export interface FixtureGitDates {
    /** ISO 8601, e.g. "2026-09-01T12:00:00". Sets GIT_AUTHOR_DATE. */
    authorDate?: string;
    /** ISO 8601. Sets GIT_COMMITTER_DATE -- the landing date `git log %cs` reports. */
    committerDate?: string;
}

export function fixtureGitEnv(dates: FixtureGitDates = {}): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) {
        if (key.startsWith("GIT_")) delete env[key];
    }
    // Absence of a global config is a normal, silent no-op for git --
    // pointing at the null device (not just a nonexistent path) is git's own
    // documented way to disable a config tier, and is what the EF-34 proposed
    // fix specifies. The system tier is the fixtures' own file instead.
    env.GIT_CONFIG_GLOBAL = GIT_NULL_CONFIG;
    env.GIT_CONFIG_SYSTEM = FIXTURE_SYSTEM_CONFIG;
    if (dates.authorDate) env.GIT_AUTHOR_DATE = dates.authorDate;
    if (dates.committerDate) env.GIT_COMMITTER_DATE = dates.committerDate;
    return env;
}

function rawGit(dir: string, args: string[], dates: FixtureGitDates = {}): string {
    const result = spawnSync("git", args, { cwd: dir, encoding: "utf8", env: fixtureGitEnv(dates) });
    if (result.status !== 0) {
        throw new Error(result.stderr || `git ${args.join(" ")} failed`);
    }
    return result.stdout.trim();
}

function normalizePath(p: string): string {
    return p.replace(/\\/g, "/").toLowerCase().replace(/\/$/, "");
}

/**
 * Whether `path` is `dir` itself (a bare `init`) or lies beneath it, judged by
 * real path. Git reports `--absolute-git-dir` with every symlink resolved, so
 * the fixture side has to be resolved too: macOS's default temp directory is
 * reached through the /var -> /private/var symlink, and comparing paths as
 * spelled tripped on every fixture there. The trailing separator keeps a
 * sibling that merely shares the fixture's name as a prefix
 * (`<fixture>-other/.git`) from counting as inside.
 */
function resolvesInside(path: string, dir: string): boolean {
    const realPath = normalizePath(realpathSync.native(path));
    const realDir = normalizePath(realpathSync.native(dir));
    return realPath === realDir || realPath.startsWith(`${realDir}/`);
}

/**
 * Run `git` against a fixture directory only. Hermetic against the invoking
 * process's own repository context regardless of what GIT_* vars it has set.
 *
 * When `args` is an `init` command, immediately verifies (via
 * `--absolute-git-dir`, compared by real path) that the resulting repository
 * resolves inside `dir` -- the EF-34 tripwire. Throws loudly if it does not.
 */
export function runGit(dir: string, args: string[], dates: FixtureGitDates = {}): string {
    const output = rawGit(dir, args, dates);
    if (args[0] === "init") {
        const absoluteGitDir = rawGit(dir, ["rev-parse", "--absolute-git-dir"]);
        if (!resolvesInside(absoluteGitDir, dir)) {
            throw new Error(
                `EF-34 tripwire: \`git init\` in fixture directory "${dir}" resolved ` +
                    `--absolute-git-dir to "${absoluteGitDir}", which is OUTSIDE the fixture. ` +
                    `A repository-context environment variable (GIT_DIR or similar) leaked ` +
                    `from the parent process -- this fixture would otherwise silently operate ` +
                    `on that repository instead of its own temp directory. Aborting before any ` +
                    `further fixture git command runs.`,
            );
        }
    }
    return output;
}
