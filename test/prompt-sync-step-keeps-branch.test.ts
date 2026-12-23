import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { expectProseToContain } from "./helpers/prose.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const SPELLS = join(process.cwd(), "src", "assets", ".arcane", "spells");

/**
 * Step 0 of the two implementing spells used to run `git checkout main` in
 * every primary checkout. When Arcane was installed on a branch that is not
 * merged yet, that removed `.arcane/`, the spells and the feature's committed
 * plan from the working tree. These tests run the commands the step actually
 * gives, in a repository of that shape, instead of asserting on its wording.
 */

/** The numbered step 0, up to step 1. */
function syncStep(spell: string): string {
  const start = spell.indexOf("0. **Sync workspace**");
  const end = spell.indexOf("\n1. ", start);
  if (start === -1 || end === -1) throw new Error("No sync step found");
  return spell.slice(start, end);
}

/** Every command in the step's bash blocks, as argument lists for `git`. */
function gitCommands(step: string): string[][] {
  const blocks = [...step.matchAll(/```bash\n([\s\S]*?)```/g)].map((match) => match[1]);
  return blocks
    .flatMap((block) => block.split("\n"))
    .map((line) => line.replace(/\s+#.*$/, "").trim())
    .filter((line) => line !== "")
    .flatMap((line) => line.split("&&"))
    .map((command) => {
      const [program, ...args] = command.trim().split(/\s+/);
      if (program !== "git") throw new Error(`Not a git command: ${command}`);
      return args;
    });
}

describe("the sync step keeps the branch where Arcane is installed", () => {
  let dir: string;
  let work: string;
  let newMain: string;

  function commit(cwd: string, message: string): void {
    runGit(cwd, ["add", "-A"]);
    runGit(cwd, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", message]);
  }

  beforeEach(async () => {
    dir = await createFixtureDir("arcane-sync-step-");
    const origin = join(dir, "origin.git");
    const seed = join(dir, "seed");
    work = join(dir, "work");
    await mkdir(origin);
    await mkdir(seed);
    runGit(origin, ["init", "-q", "--bare", "-b", "main"]);

    // `main` has the project and no Arcane.
    runGit(seed, ["init", "-q", "-b", "main"]);
    await writeFile(join(seed, "app.txt"), "app\n");
    commit(seed, "app");
    runGit(seed, ["remote", "add", "origin", origin]);
    runGit(seed, ["push", "-q", "origin", "main"]);

    // The branch has Arcane and a committed plan.
    runGit(dir, ["clone", "-q", origin, work]);
    runGit(work, ["checkout", "-q", "-b", "try-arcane"]);
    await writeFile(join(work, ".arcane.json"), "{}\n");
    await mkdir(join(work, "features", "farewell"), { recursive: true });
    await writeFile(join(work, "features", "farewell", "stories.json"), "{}\n");
    commit(work, "install Arcane and plan");

    // `main` moves on, so a step that fetches nothing is caught too.
    await writeFile(join(seed, "later.txt"), "later\n");
    commit(seed, "later");
    runGit(seed, ["push", "-q", "origin", "main"]);
    newMain = runGit(seed, ["rev-parse", "HEAD"]);
  }, HEAVY_TEST_TIMEOUT);

  afterEach(async () => {
    await removeFixtureDir(dir);
  });

  function runStep(step: string): void {
    const commands = gitCommands(step);
    expect(commands.length).toBeGreaterThan(0);
    for (const args of commands) runGit(work, args);
  }

  it.each(["spell-implement.md", "spell-full-cycle.md"])(
    "%s fetches main and leaves the branch and its files in place",
    async (name) => {
      runStep(syncStep(await readFile(join(SPELLS, name), "utf8")));

      expect(runGit(work, ["branch", "--show-current"])).toBe("try-arcane");
      expect(existsSync(join(work, ".arcane.json"))).toBe(true);
      expect(existsSync(join(work, "features", "farewell", "stories.json"))).toBe(true);
      expect(runGit(work, ["rev-parse", "origin/main"])).toBe(newMain);
    },
    HEAVY_TEST_TIMEOUT,
  );

  it(
    "the check fails on the step it replaced",
    () => {
      runStep(
        "0. **Sync workspace**\n   ```bash\n   git fetch --prune origin\n   git checkout main && git pull --ff-only\n   ```\n",
      );

      expect(runGit(work, ["branch", "--show-current"])).toBe("main");
      expect(existsSync(join(work, ".arcane.json"))).toBe(false);
      expect(existsSync(join(work, "features", "farewell", "stories.json"))).toBe(false);
    },
    HEAVY_TEST_TIMEOUT,
  );
});

describe("spell-full-cycle starts its topic branch from a base that has the feature's files", () => {
  it("uses the current branch when origin/main lacks Arcane or the plan", async () => {
    const fullCycle = await readFile(join(SPELLS, "spell-full-cycle.md"), "utf8");
    expectProseToContain(
      fullCycle,
      "Start it from `origin/main`, except when the current branch has Arcane (`.arcane/`), this feature's committed plan or other commits it builds on, and `origin/main` does not.",
    );
    expectProseToContain(fullCycle, "Then start it from the current branch");
  });
});
