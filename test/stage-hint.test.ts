// The `git add` line after `spell init`, against real git: it must run, and it
// must stage the installed files and nothing else.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { stageHint } from "../src/modules/stage-hint.js";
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

function commit(...files: string[]): void {
  runGit(dir, ["add", "-f", ...files]);
  runGit(dir, ["-c", "user.name=Tests", "-c", "user.email=test@example.invalid", "commit", "-m", "seed"]);
}

/** Runs the hint as a shell would, and returns what is staged. */
async function stage(files: string[]): Promise<{ args: string[]; ignored: string[]; staged: string[] }> {
  const hint = await stageHint(dir, files, true);
  if (hint.args.length > 0) runGit(dir, ["add", ...hint.args.map((arg) => arg.replace(/^"(.*)"$/, "$1"))]);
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

  it("quotes a custom agent name", async () => {
    const agent = ".github/agents/o'brien [qa].agent.md";
    await put(".github/agents/own.agent.md");
    await put(agent);

    const { args, staged } = await stage([agent]);

    expect(args).toEqual([`":(literal)${agent}"`]);
    expect(staged).toEqual([agent]);
  }, HEAVY_TEST_TIMEOUT);
});
