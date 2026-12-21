// The `git add` line after `spell init`, against real git: it must run, and it
// must stage the installed files and nothing else.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { stageHint, type StageHint } from "../src/modules/stage-hint.js";
import { createFixtureDir, removeFixtureDir, runGit } from "./helpers/git-fixture.js";
import { HEAVY_TEST_TIMEOUT } from "./helpers/timeouts.js";

const COMMAND = ".claude/commands/spell-review.md";
const SKILL = ".agents/skills/spell-review/SKILL.md";

let dir: string;

beforeEach(async () => {
  dir = await createFixtureDir("stage-hint-");
  runGit(dir, ["init", "-b", "main"]);
});

afterEach(() => removeFixtureDir(dir));

async function put(file: string): Promise<void> {
  await fs.mkdir(join(dir, file, ".."), { recursive: true });
  await fs.writeFile(join(dir, file), "content\n");
}

const COMMIT = ["-c", "user.name=Tests", "-c", "user.email=test@example.invalid", "commit", "-m", "seed"];

function commit(...files: string[]): void {
  runGit(dir, ["add", "-f", ...files]);
  runGit(dir, COMMIT);
}

/** The printed arguments as a shell hands them to git: a real one wherever there is one. */
function asShellReads(args: string[]): string[] {
  if (process.platform === "win32") return args.map((arg) => arg.replace(/^"(.*)"$/, "$1"));
  return spawnSync("sh", ["-c", `printf '%s\\0' ${args.join(" ")}`], { cwd: dir, encoding: "utf8" })
    .stdout.split("\0").slice(0, -1);
}

/** Runs the hint as a shell would, and returns what is staged. */
async function stage(files: string[]): Promise<StageHint & { staged: string[] }> {
  const hint = await stageHint(dir, files, true);
  if (hint.args.length > 0) runGit(dir, ["add", ...asShellReads(hint.args)]);
  const staged = runGit(dir, ["diff", "--cached", "--name-only"]).split("\n").filter(Boolean);
  return { ...hint, staged };
}

describe("stageHint", () => {
  it("names the spell files by pattern beside the operator's own command", async () => {
    await put(".claude/commands/mine.md");
    commit(".claude/commands/mine.md");
    await put(COMMAND);
    await fs.appendFile(join(dir, ".claude/commands/mine.md"), "unrelated edit\n");

    const { args, staged } = await stage([COMMAND]);

    expect(args).toEqual(['".claude/commands/spell-*"']);
    expect(staged).toEqual([COMMAND]);
  }, HEAVY_TEST_TIMEOUT);

  it("names files one by one when the operator has a spell-named file of their own", async () => {
    await put(".claude/commands/spell-mine.md");
    await put(COMMAND);

    const { args, staged } = await stage([COMMAND]);

    expect(args).toEqual([COMMAND]);
    expect(staged).toEqual([COMMAND]);
  }, HEAVY_TEST_TIMEOUT);

  // Creating a directory link needs a privilege some Windows machines lack.
  it.skipIf(process.platform === "win32").each([
    { link: ".claude", target: "shared/claude" },
    { link: ".claude/commands", target: "../shared/commands" },
    { link: ".agents/skills", target: "../shared/skills" },
  ])("stages files installed through the linked directory $link", async ({ link, target }) => {
    await fs.mkdir(join(dir, link, "..", target), { recursive: true });
    await fs.mkdir(join(dir, link, ".."), { recursive: true });
    await fs.symlink(target, join(dir, link));
    await put(COMMAND);
    await put(SKILL);

    const { staged } = await stage([COMMAND, SKILL]);

    expect(staged).toHaveLength(2);
    expect(staged.some((file) => file.startsWith("shared/"))).toBe(true);
  }, HEAVY_TEST_TIMEOUT);

  it("leaves out a tracked file inside an ignored directory, which git would refuse", async () => {
    await put(COMMAND);
    commit(COMMAND);
    await fs.writeFile(join(dir, ".gitignore"), ".claude/\n");
    await fs.appendFile(join(dir, COMMAND), "replaced\n");

    const { ignored, staged } = await stage([COMMAND, ".gitignore"]);

    expect(ignored).toEqual([COMMAND]);
    expect(staged).toEqual([".gitignore"]);
  }, HEAVY_TEST_TIMEOUT);

  it.each(["o'brien [qa]", "it's $HOME"])("quotes a custom agent name: %s", async (name) => {
    const agent = `.github/agents/${name}.agent.md`;
    await put(".github/agents/own.agent.md");
    await put(agent);

    expect((await stage([agent])).staged).toEqual([agent]);
  }, HEAVY_TEST_TIMEOUT);

  // Git adds nothing across a repository boundary, and naming the boundary
  // itself would stage the operator's submodule pointer.
  describe.each([".agents/skills", ".agents"])("with a repository of its own at %s", (nested) => {
    beforeEach(async () => {
      await put(`${nested}/own.md`);
      runGit(join(dir, nested), ["init", "-b", "main"]);
      runGit(join(dir, nested), ["add", "."]);
      runGit(join(dir, nested), COMMIT);
      await put(SKILL);
      await put(COMMAND);
    });

    it("leaves a nested clone out and says so", async () => {
      const { nested: leftOut, staged } = await stage([SKILL, COMMAND]);

      expect(leftOut).toEqual([SKILL]);
      expect(staged).toEqual([COMMAND]);
    }, HEAVY_TEST_TIMEOUT);

    it("leaves a submodule and its moved pointer alone", async () => {
      runGit(dir, ["add", nested]);
      runGit(dir, COMMIT);
      runGit(join(dir, nested), [...COMMIT, "--allow-empty"]);

      expect((await stage([SKILL, COMMAND])).staged).toEqual([COMMAND]);

      // Not checked out: only the outer repository knows it is a submodule.
      runGit(dir, ["reset"]);
      await removeFixtureDir(join(dir, nested, ".git"));
      expect((await stage([SKILL, COMMAND])).staged).toEqual([COMMAND]);
    }, HEAVY_TEST_TIMEOUT);
  });

  it("does not name a directory holding the operator's files before there is a repository", async () => {
    await put(".claude/commands/mine.md");
    await put(COMMAND);

    expect((await stageHint(dir, [COMMAND], false)).args).toEqual(['".claude/commands/spell-*"']);
  });
});
