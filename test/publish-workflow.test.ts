import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

async function runTarballWait(readyAt: number) {
  const workflow = parse(await fs.readFile(".github/workflows/publish.yml", "utf8")) as {
    jobs: { publish: { steps: { name: string; run?: string }[] } };
  };
  const step = workflow.jobs.publish.steps.find(({ name }) =>
    name === "Wait for published tarball to become downloadable",
  );
  if (!step?.run) throw new Error("Publish workflow is missing its tarball wait");

  // Execute the real step with a virtual clock and an npm endpoint that returns
  // 404 until the tarball can be downloaded through the normal install path.
  const fixtures = `
    sleep() { SECONDS=$((SECONDS + $1)); }
    timeout() {
      local seconds="\${2%s}"
      if (( seconds < 1 || seconds > 15 )); then exit 2; fi
      shift 2
      "$@"
    }
    npm() {
      if (( SECONDS < ${readyAt} )); then
        echo "npm error 404 Not Found" >&2
        return 1
      fi
      local archive="arcane-cli-$VERSION.tgz"
      touch "$VERIFY_DIR/$archive"
      echo "$archive"
    }
    curl() {
      if [[ "$*" == *"arcane-cli-$VERSION.tgz?arcane-verify="* ]]; then
        touch "$VERIFY_DIR/direct.tgz"
      else
        return 1
      fi
    }
    tar() { test "$1" = "-tzf" && test -f "$2"; }
  `;
  return spawnSync("bash", ["-c", fixtures + step.run], {
    encoding: "utf8",
    timeout: 5_000,
  });
}

describe("npm publish workflow", () => {
  it("pins an npm major compatible with the configured Node runtime", async () => {
    const workflow = await fs.readFile(
      join(process.cwd(), ".github", "workflows", "publish.yml"),
      "utf8",
    );

    expect(workflow).toContain("node-version: 24");
    expect(workflow).toContain("npm install -g npm@11.16.0");
    expect(workflow).not.toContain("npm install -g npm@latest");
  });

  it("supports manual recovery after an approved publish failure", async () => {
    const workflow = await fs.readFile(
      join(process.cwd(), ".github", "workflows", "publish.yml"),
      "utf8",
    );

    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("npm publish --provenance --access public");
  });

  it("installs and exercises the packed CLI before publishing", async () => {
    const workflow = await fs.readFile(
      join(process.cwd(), ".github", "workflows", "publish.yml"),
      "utf8",
    );

    expect(workflow).toContain('npm run check:release -- --save "$TARBALL"');
    expect(workflow).toContain('TARBALL="$RUNNER_TEMP/arcane-cli-$APPROVED_VERSION.tgz"');
    expect(workflow).toContain('npm publish --provenance --access public "$RUNNER_TEMP/arcane-cli-$APPROVED_VERSION.tgz"');
    expect(workflow).toContain('npm run check:release -- --published "$RUNNER_TEMP/arcane-cli-$APPROVED_VERSION.tgz"');
    expect(workflow).toContain('npm run check:release -- --save "$TARBALL" "$INSTALL_DIR"');
    expect(workflow).not.toMatch(/npm install .*\$TARBALL/);
    expect(workflow).toContain('"$CLI" --version');
    expect(workflow).toContain('"$CLI" status');
    expect(workflow.indexOf("Verify packed package is installable")).toBeLessThan(
      workflow.indexOf("Publish to npm (OIDC trusted publishing — no token)"),
    );
  });

  it("accepts a standard npm download after the delay seen with v1.23.1", async () => {
    const result = await runTarballWait(480);
    expect(result.error).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout).toContain("Downloaded and inspected");
  });

  it("reports a timed-out standard download even if the direct registry probe succeeds", async () => {
    const result = await runTarballWait(1_000);
    expect(result.error).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(1);
    expect(result.stdout).toContain("Direct registry probe downloaded");
    expect(result.stdout).toMatch(/did not verify after 90\ds/);
    expect(result.stdout).toContain("npm error 404");
  });
});

describe("release drift workflow", () => {
  it("checks main when either the package version or the changelog changes", async () => {
    const workflow = parse(await fs.readFile(".github/workflows/release-drift.yml", "utf8"));
    expect(workflow.on.push.branches).toEqual(["main"]);
    expect(workflow.on.push.paths).toEqual(expect.arrayContaining(["package.json", "CHANGELOG.md"]));
  });

  it.each([
    ["1.9.0", "Waiting for manual approval"],
    ["1.10.0", "No pending release"],
    ["1.11.0", "No pending release"],
    ["offline", ""],
  ])("only reports status for npm latest %s", async (latest, expected) => {
    const workflow = parse(await fs.readFile(".github/workflows/release-drift.yml", "utf8"));
    const step = workflow.jobs["drift-check"].steps.find((s: { run?: string }) => s.run);
    const fixture = `
      set -euo pipefail
      d="$(mktemp -d)"
      trap 'rm -rf "$d"' EXIT
      cd "$d"
      export GITHUB_STEP_SUMMARY="$d/summary"
      node() { echo 1.10.0; }
      npm() { [[ "$1" == view && "$LATEST" != offline ]] || return 9; echo "$LATEST"; }
      gh() { exit 10; }
      git() { exit 11; }
    `;
    const r = spawnSync("bash", ["-c", fixture + step.run + '\ncat "$GITHUB_STEP_SUMMARY"'], {
      encoding: "utf8", timeout: 5000,
      env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, LATEST: latest, GITHUB_SHA: "fixture" },
    });
    expect(r.status, r.stderr).toBe(expected ? 0 : 9);
    if (expected) expect(r.stdout).toContain(expected);
    else expect(r.stdout).toBe("");
  });

  it("has no permission or command to cut a release or dispatch a publisher", async () => {
    const source = await fs.readFile(".github/workflows/release-drift.yml", "utf8");
    const workflow = parse(source);
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(source).not.toMatch(/:\s*write\b|secrets\.|gh release|workflow run|npm publish|git push/);
    expect(workflow.jobs["drift-check"].steps.find((step: { run?: string }) => step.run).run)
      .toContain("Waiting for manual approval");
  });
});

const sha = "a".repeat(40);
const version = "1.10.0";

// Run the actual shell steps with local stand-ins. No credentials, remote or registry.
async function exercise(overrides: Record<string, string> = {}) {
  const workflow = parse(await fs.readFile(".github/workflows/publish.yml", "utf8"));
  const steps = workflow.jobs.publish.steps as { name: string; run: string }[];
  const approval = steps.find(s => s.name === "Check publication approval")!;
  const release = steps.find(s => s.name.startsWith("Verify release state"))!;
  const fixture = `
    set -euo pipefail
    d="$(mktemp -d)"
    trap 'rm -rf "$d"' EXIT
    cd "$d"
    mkdir -p node_modules/.bin
    printf '{"name":"arcane-cli","version":"1.10.0"}' > package.json
    printf '#!/bin/bash\\necho "check $*"\\nexit "$CHECK_STATUS"\\n' > node_modules/.bin/tsx
    chmod +x node_modules/.bin/tsx
    git() { echo "$HEAD_SHA"; }
    npm() {
      [[ "$1" == view ]] || exit 10
      [[ "$REGISTRY" == ok ]] || exit 11
      if [[ "$3" == versions ]]; then echo "$VERSIONS"; else echo "$LATEST"; fi
    }
    gh() {
      case "$2" in
        */matching-refs/*) echo "$EXISTING" ;;
        */releases/tags/*) echo "$PUBLIC" ;;
        */ref/heads/main) echo "$MAIN_SHA" ;;
        */ref/tags/*) echo "$TAG_SHA" ;;
        create) echo "created $*" ;;
        *) exit 12 ;;
      esac
    }
  `;
  return spawnSync("bash", ["-c", [fixture, approval.run, release.run, "echo publish-allowed"].join("\n")], {
    encoding: "utf8", timeout: 5000,
    env: {
      PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, GITHUB_REPOSITORY: "example/repo",
      GITHUB_SHA: sha, HEAD_SHA: sha, APPROVED_COMMIT: sha, APPROVED_VERSION: version,
      MAIN_SHA: sha, TAG_SHA: sha, REGISTRY: "ok", VERSIONS: '["1.9.0"]', LATEST: "1.9.0",
      EXISTING: "", PUBLIC: "true", CHECK_STATUS: "0", ...overrides,
    },
  });
}

describe("explicit release approval", () => {
  it("only accepts a fresh manual dispatch from main for this repository", async () => {
    const workflow = parse(await fs.readFile(".github/workflows/publish.yml", "utf8"));
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    const { inputs } = workflow.on.workflow_dispatch;
    for (const key of ["version", "commit"]) expect(inputs[key]).toMatchObject({ required: true, type: "string" });
    expect(workflow.concurrency["cancel-in-progress"]).toBe(false);
    const job = workflow.jobs.publish;
    expect(job.if).toContain("github.repository == 'codemagicianhq/arcane'");
    expect(job.if).toContain("github.event_name == 'workflow_dispatch'");
    expect(job.if).toContain("github.ref == 'refs/heads/main'");
    expect(job.if).toContain("github.run_attempt == '1'");
    expect(job.if).toContain("inputs.commit == github.sha");
    const commands = job.steps.map((s: { run?: string }) => s.run).join("\n");
    expect(job.needs).toBe("platforms");
    expect(commands.indexOf("npm run check:release -- --save")).toBeGreaterThan(0);
    expect(commands.indexOf("npm run check:release -- --save")).toBeLessThan(commands.indexOf("gh release create"));
    expect(commands.indexOf("gh release create")).toBeLessThan(commands.indexOf("npm publish"));
  });

  it("creates a release at the confirmed SHA after checking the UTC date", async () => {
    const r = await exercise();
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("--publishing\ncreated release create v1.10.0 --target " + sha);
    expect(r.stdout).toContain("publish-allowed");
  });

  it("recovers a published GitHub release only at the original commit", async () => {
    const r = await exercise({ EXISTING: sha });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).not.toMatch(/created|--publishing/);
    expect(r.stdout).toContain("publish-allowed");
  });

  it.each<Record<string, string>>([
    { APPROVED_VERSION: "" }, { APPROVED_VERSION: "1.10.1" }, { APPROVED_VERSION: "1.10.0; exit 0" },
    { APPROVED_COMMIT: "a" }, { APPROVED_COMMIT: "b".repeat(40) }, { HEAD_SHA: "different" },
    { MAIN_SHA: "advanced" }, { EXISTING: "wrong" }, { EXISTING: sha, PUBLIC: "false" },
    { REGISTRY: "offline" }, { LATEST: "1.11.0" }, { VERSIONS: '["1.10.0"]' },
    { VERSIONS: "[]" }, { CHECK_STATUS: "1" },
  ])("stops before release creation for %j", async (env) => {
    const r = await exercise(env);
    expect(r.status).not.toBe(0);
    expect(r.stdout).not.toMatch(/created|publish-allowed/);
  });

  it("stops npm if the resulting tag points elsewhere", async () => {
    const r = await exercise({ TAG_SHA: "different" });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toContain("created release");
    expect(r.stdout).not.toContain("publish-allowed");
  });
});

describe("release platform gate", () => {
  it("requires all three successful install steps from main CI on this commit", async () => {
    const { jobs } = parse(await fs.readFile(".github/workflows/publish.yml", "utf8"));
    expect(jobs.platforms.permissions).toEqual({ actions: "read" });
    const ci = parse(await fs.readFile(".github/workflows/ci.yml", "utf8"));
    const matrix = ci.jobs["auth-cross-platform"];
    expect(matrix.steps).toContainEqual({ name: "Verify release installs", run: "npm run check:release" });
    const results = matrix.strategy.matrix.os.map((os: string) => ({
      name: matrix.name.replace("${{ matrix.os }}", os), conclusion: "success",
      steps: [{ name: "Verify release installs", conclusion: "success" }],
    }));
    const fixture = `
      gh() {
        case "$2" in
          */ci.yml/runs"?branch=main&event=push&head_sha=$GITHUB_SHA&per_page=1") echo "$RUN_ID" ;;
          */runs/42/jobs?per_page=100) echo "$JOBS" ;;
          *) exit 2 ;;
        esac
      }
    `;
    function check(rows: unknown[], id = "42") {
      return spawnSync("bash", ["-c", fixture + jobs.platforms.steps[0].run], {
        encoding: "utf8", timeout: 5000,
        env: { PATH: process.env.PATH, GITHUB_REPOSITORY: "example/repo", GITHUB_SHA: sha,
          RUN_ID: id, JOBS: JSON.stringify({ jobs: rows }) },
      });
    }
    const ok = check(results);
    expect(ok.status, ok.stderr).toBe(0);
    expect(check(results, "").status).not.toBe(0);
    expect(check(results.slice(1)).status).not.toBe(0);
    results[0].steps[0].conclusion = "skipped";
    expect(check(results).status).not.toBe(0);
  });
});
