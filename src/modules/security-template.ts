import { stringify } from "yaml";
import { checkoutAction } from "./security-template-checkout.js";

// These documents are emitted to stdout only. Never write to provider discovery paths.
export function securityTemplate(provider: "github" | "azure"): string {
  const daily = "17 4 * * *";
  const weekly = "47 5 * * 1";
  const paths = ["package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock",
    "pnpm-lock.yaml", "bun.lock", "bun.lockb", ".mcp.json", "mcp.json", "*.mjs"].map(file => "**/" + file);
  const command = (mode: string) => "spell security check " + mode;
  if (provider === "github") {
    return stringify({
      name: "Security coverage",
      on: { schedule: [{ cron: daily }, { cron: weekly }], push: { branches: ["main"], paths } },
      permissions: { contents: "read" },
      concurrency: { group: "security-coverage", "cancel-in-progress": false },
      jobs: {
        coverage: {
          "runs-on": ["self-hosted", "arcane-security"],
          "timeout-minutes": 30,
          env: {
            ARCANE_SECURITY_CI_REF: "${{ github.ref }}",
            ARCANE_SECURITY_CI_REVISION: "${{ github.sha }}",
          },
          steps: [
            { uses: checkoutAction, with: { "persist-credentials": false } },
            { name: "Audit dependencies", if: `github.event.schedule != '${weekly}'`, run: command("daily") },
            { name: "Review upgrades, code and secrets", if: `github.event.schedule == '${weekly}'`, run: command("weekly") },
          ],
        },
      },
    });
  }
  return stringify({
    trigger: { branches: { include: ["main"] }, paths: { include: paths } },
    pr: "none",
    schedules: [daily, weekly].map((cron, i) => ({
      cron, displayName: i ? "Weekly" : "Daily", branches: { include: ["main"] }, always: true,
    })),
    pool: { name: "arcane-security" },
    jobs: [{
      job: "Coverage", timeoutInMinutes: 30,
      variables: {
        ARCANE_SECURITY_CI_REF: "$(Build.SourceBranch)",
        ARCANE_SECURITY_CI_REVISION: "$(Build.SourceVersion)",
      },
      steps: [
        { checkout: "self", persistCredentials: false, clean: true },
        { bash: command("daily"), condition: "and(succeeded(), ne(variables['Build.CronSchedule.DisplayName'], 'Weekly'))" },
        { bash: command("weekly"), condition: "and(succeeded(), eq(variables['Build.CronSchedule.DisplayName'], 'Weekly'))" },
      ],
    }],
  });
}

/** Separate from scheduled jobs. Install only via trusted provider policy. */
export function readinessTemplate(provider: "github-pr" | "azure-pr"): string {
  const command = 'spell security readiness --base "$PR_BASE" --head "$PR_HEAD" --branch "$PR_BRANCH" --merge-checkout';
  if (provider === "github-pr") {
    return stringify({
      name: "PR readiness",
      on: { pull_request: { types: ["opened", "reopened", "synchronize", "ready_for_review", "edited"] } },
      permissions: { contents: "read" },
      jobs: {
        readiness: {
          "runs-on": ["self-hosted", "arcane-pr-isolated"],
          "timeout-minutes": 30,
          steps: [
            { uses: checkoutAction, with: { "persist-credentials": false, "fetch-depth": 0 } },
            { name: "Check revision", run: command, env: {
              PR_BASE: "${{ github.event.pull_request.base.sha }}",
              PR_HEAD: "${{ github.event.pull_request.head.sha }}",
              PR_BRANCH: "${{ github.event.pull_request.head.ref }}",
              ARCANE_SECURITY_REPOSITORY: "${{ github.repository_id }}",
            } },
          ],
        },
      },
    });
  }
  return stringify({
    trigger: "none", pr: "none",
    pool: { name: "arcane-pr-isolated" },
    jobs: [{
      job: "Readiness", timeoutInMinutes: 30,
      steps: [
        { checkout: "self", persistCredentials: false, clean: true, fetchDepth: 0 },
        { bash: [
          "set -eu",
          'test "$BUILD_REASON" = PullRequest',
          'PR_BASE="$(git rev-parse HEAD^1)"',
          'PR_HEAD="$SYSTEM_PULLREQUEST_SOURCECOMMITID"',
          'PR_BRANCH="${SYSTEM_PULLREQUEST_SOURCEBRANCH#refs/heads/}"',
          'export ARCANE_SECURITY_REPOSITORY="$BUILD_REPOSITORY_ID"',
          command,
        ].join("\n") },
      ],
    }],
  });
}

// Render only. Never call crontab, register a service or change the checkout.
export function localSchedule(): string {
  const guard = 'cd "${ARCANE_SECURITY_ROOT:?}" && test "$(git symbolic-ref --quiet --short HEAD)" = "${ARCANE_SECURITY_BRANCH:-main}"';
  return [
    "# Local cron time. Supply an absolute checkout, trusted PATH, feed and protected store.",
    "17 4 * * * " + guard + " && spell security check daily",
    "47 5 * * 1 " + guard + " && spell security check weekly",
    "",
  ].join("\n");
}
