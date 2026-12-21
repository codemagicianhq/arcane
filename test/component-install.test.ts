import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAllComponents, getComponent } from "../src/modules/registry.js";
import { planComponentInstall, executeInstallPlan, type InstallPlan } from "../src/modules/component-install.js";
import { removeFixtureDir } from "./helpers/fixture-dir.js";

const ASSETS_DIR = join(process.cwd(), "src/assets");
const TESTING = ".arcane/governance/testing-standards.md";

async function listAll(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (e.isFile()) out.push(join(e.parentPath, e.name));
  }
  return out.sort();
}

describe("component install plan — review leftovers", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(join(tmpdir(), "component-install-"));
  });

  afterEach(async () => {
    await removeFixtureDir(tmpDir);
  });

  describe("planComponentInstall", () => {
    it("adopts an unrecorded file identical to the packaged one instead of refusing it", async () => {
      await fs.mkdir(join(tmpDir, ".arcane/governance"), { recursive: true });
      await fs.copyFile(join(ASSETS_DIR, TESTING), join(tmpDir, TESTING));

      const plan = await planComponentInstall(getComponent("testing-standards"), tmpDir, ASSETS_DIR, {});

      expect(plan.files.map((f) => f.state)).toEqual(["identical"]);
      expect(plan.toCopy.map((f) => f.file)).toEqual([TESTING]);
      expect(plan.conflicts).toEqual([]);
    });

    it("still refuses a differing file without --force", async () => {
      await fs.mkdir(join(tmpDir, ".arcane/governance"), { recursive: true });
      await fs.writeFile(join(tmpDir, TESTING), "mine\n");

      const plan = await planComponentInstall(getComponent("testing-standards"), tmpDir, ASSETS_DIR, {});

      expect(plan.conflicts.map((f) => f.state)).toEqual(["differs"]);
      expect(plan.toCopy).toEqual([]);
    });

    it("treats a directory at a destination as a conflict even under --force, and never hashes it", async () => {
      await fs.mkdir(join(tmpDir, TESTING), { recursive: true });

      const plain = await planComponentInstall(getComponent("testing-standards"), tmpDir, ASSETS_DIR, {});
      const forced = await planComponentInstall(getComponent("testing-standards"), tmpDir, ASSETS_DIR, { force: true });

      for (const plan of [plain, forced]) {
        expect(plan.files.map((f) => f.state)).toEqual(["directory"]);
        expect(plan.conflicts.map((f) => f.file)).toEqual([TESTING]);
        expect(plan.toCopy).toEqual([]);
      }
    });

    it("keeps a directory at a skipExisting destination, as it keeps any present file", async () => {
      const component = getComponent("line-ending-baseline");
      expect(component.skipExisting).toBe(true);
      await fs.mkdir(join(tmpDir, component.files[0]), { recursive: true });

      for (const force of [false, true]) {
        const plan = await planComponentInstall(component, tmpDir, ASSETS_DIR, { force });

        expect(plan.kept.map((f) => f.file)).toEqual(component.files);
        expect(plan.conflicts).toEqual([]);
      }
    });

    // Every user-owned component, so one added later is covered too (ARC-019).
    it.each(getAllComponents().filter((c) => c.skipExisting).map((c) => c.name))(
      "never plans to write over a file of %s that is present, --force or not",
      async (name) => {
        const component = getComponent(name);
        // One file left out, where there are several: an absent one is still created.
        const absent = component.files.length > 1 ? [component.files[0]] : [];
        const present = component.files.slice(absent.length);
        for (const file of present) {
          await fs.mkdir(join(tmpDir, file, ".."), { recursive: true });
          await fs.writeFile(join(tmpDir, file), "mine\n");
        }

        for (const force of [false, true]) {
          const plan = await planComponentInstall(component, tmpDir, ASSETS_DIR, { force });

          expect(plan.kept.map((f) => f.file)).toEqual(present);
          expect(plan.toCopy.map((f) => f.file)).toEqual(absent);
          expect(plan.conflicts).toEqual([]);
        }
      },
    );

    // File symlinks need a privilege Windows test machines do not have.
    it.skipIf(process.platform === "win32")("keeps a dangling link at a skipExisting destination, --force or not", async () => {
      const component = getComponent("line-ending-baseline");
      await fs.symlink("gone", join(tmpDir, component.files[0]));

      for (const force of [false, true]) {
        const plan = await planComponentInstall(component, tmpDir, ASSETS_DIR, { force });

        expect(plan.kept.map((f) => f.file)).toEqual(component.files);
        expect(plan.toCopy).toEqual([]);
      }
    });
  });

  describe("executeInstallPlan is atomic", () => {
    const src = join(ASSETS_DIR, TESTING);
    const planFor = (toCopy: InstallPlan["toCopy"]): InstallPlan => ({
      component: getComponent("testing-standards"),
      files: toCopy,
      toCopy,
      kept: [],
      conflicts: [],
    });

    it("removes the files it created when a later copy fails, and rethrows", async () => {
      // A FILE where the second destination's parent directory must be makes ensureDir throw.
      await fs.writeFile(join(tmpDir, "blocked"), "not a directory\n");
      const before = await listAll(tmpDir);
      const plan = planFor([
        { file: "first/a.md", src, state: "missing" },
        { file: "blocked/b.md", src, state: "missing" },
      ]);

      await expect(executeInstallPlan(plan, tmpDir)).rejects.toThrow();

      expect(await listAll(tmpDir)).toEqual(before);
      await expect(fs.stat(join(tmpDir, "first"))).rejects.toThrow();
    });

    it("restores the previous content of a file it overwrote when a later copy fails", async () => {
      await fs.writeFile(join(tmpDir, "mine.md"), "mine\n");
      await fs.writeFile(join(tmpDir, "blocked"), "not a directory\n");
      const plan = planFor([
        { file: "mine.md", src, state: "differs" },
        { file: "blocked/b.md", src, state: "missing" },
      ]);

      await expect(executeInstallPlan(plan, tmpDir)).rejects.toThrow();

      expect(await fs.readFile(join(tmpDir, "mine.md"), "utf8")).toBe("mine\n");
    });

    it("does not overwrite a file that appeared after the plan was made, and undoes the rest", async () => {
      await fs.writeFile(join(tmpDir, "late.md"), "mine\n");
      const plan = planFor([
        { file: "first/a.md", src, state: "missing" },
        { file: "late.md", src, state: "missing" },
      ]);

      await expect(executeInstallPlan(plan, tmpDir)).rejects.toThrow("late.md");

      expect(await fs.readFile(join(tmpDir, "late.md"), "utf8")).toBe("mine\n");
      await expect(fs.stat(join(tmpDir, "first"))).rejects.toThrow();
    });

    /** A second entry that cannot be written: its parent is a file. */
    const failing = async () => {
      await fs.writeFile(join(tmpDir, "blocked"), "not a directory\n");
      return { file: "blocked/b.md", src, state: "missing" as const };
    };

    it("leaves a directory that was already there, empty or not", async () => {
      await fs.mkdir(join(tmpDir, "mine/empty"), { recursive: true });
      const plan = planFor([{ file: "mine/empty/new/a.md", src, state: "missing" }, await failing()]);

      await expect(executeInstallPlan(plan, tmpDir)).rejects.toThrow();

      expect(await fs.readdir(join(tmpDir, "mine/empty"))).toEqual([]);
    });

    // File symlinks need a privilege Windows test machines do not have.
    it.skipIf(process.platform === "win32").each([
      { target: "kept.md", state: "differs" as const },
      { target: "gone.md", state: "missing" as const },
    ])("puts a replaced link back ($target)", async ({ target, state }) => {
      await fs.writeFile(join(tmpDir, "kept.md"), "mine\n");
      await fs.symlink(target, join(tmpDir, "link.md"));
      const plan = planFor([{ file: "link.md", src, state }, await failing()]);

      await expect(executeInstallPlan(plan, tmpDir)).rejects.toThrow();

      expect(await fs.readlink(join(tmpDir, "link.md"))).toBe(target);
      expect(await fs.readFile(join(tmpDir, "kept.md"), "utf8")).toBe("mine\n");
    });

    // Root ignores file modes, and Windows has none to set this way.
    it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
      "does not report a file the failing copy never changed",
      async () => {
        await fs.writeFile(join(tmpDir, "locked.md"), "mine\n", { mode: 0o444 });
        const leftovers: string[] = [];
        const plan = planFor([{ file: "locked.md", src, state: "differs" }]);

        await expect(executeInstallPlan(plan, tmpDir, { leftovers })).rejects.toThrow();

        expect(leftovers).toEqual([]);
      },
    );

    it("records every file and its hash when nothing fails", async () => {
      const plan = planFor([
        { file: "first/a.md", src, state: "missing" },
        { file: "second/b.md", src, state: "missing" },
      ]);

      const { files, fileHashes } = await executeInstallPlan(plan, tmpDir);

      expect(files).toEqual(["first/a.md", "second/b.md"]);
      expect(Object.keys(fileHashes)).toEqual(files);
      expect(await fs.readFile(join(tmpDir, "second/b.md"), "utf8")).toBe(await fs.readFile(src, "utf8"));
    });
  });
});
