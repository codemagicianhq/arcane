/**
 * The hosted pull request gate (architecture D1, D3, D4, D6 and D12 of features/security-review-enforcement).
 * One workflow, three jobs, one secret. The document is printed only: installing it is the project's own step.
 */
import { stringify } from "yaml";

export type Reviewer = "claude" | "codex";

// Pinned by commit. The first two are the commits the SR-01 spike ran; the third has not been run by Arcane.
export const actions = {
  checkout: "actions/checkout@11d5960a326750d5838078e36cf38b85af677262", // v4.4.0
  claude: "anthropics/claude-code-action@bbf0250c9672175517039bce8e01e0ec1dfc7b23", // v1.0.298
  codex: "openai/codex-action@10cb888d2ed3b99867f7e7ccff174a861a75aeb6", // v1.9
} as const;

/** The only tools the reviewing session may use. */
export const allowedTools = ["Read", "Grep", "Glob"] as const;
/**
 * Every other tool a session was seen to offer (SR-01 test 5) or is known to offer. `--allowedTools` alone
 * did not act as a whitelist there, so each is denied by name.
 */
export const deniedTools = [
  "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Task", "Agent",
  "CronCreate", "CronDelete", "CronList", "EnterWorktree", "ExitWorktree", "ListAgents", "ReportFindings",
  "ScheduleWakeup", "SendMessage", "Skill", "TaskStop", "ToolSearch", "Workflow",
] as const;

export const gateCheckName = "Security review gate";
export const feedWorkflow = "security-feed.yml";
export const feedArtifact = "security-feed";
export const reviewEnvironment = "security-review";

const expr = (text: string) => "${{ " + text + " }}";
const pr = (field: string) => expr("github.event.pull_request." + field);
const lines = (...rows: string[]) => rows.join("\n") + "\n";
// The run's own short-lived credential, scoped by each job's `permissions`.
const token = expr("github.token");

const install = {
  name: "Install the pinned Arcane CLI",
  // No install scripts: nothing but the published files of that one version runs here.
  run: 'npm install --global --ignore-scripts "$ARCANE_CLI"\n',
};

/** The agreed feed, taken only from a scheduled or manually started run of the feed workflow on this repository's default branch. */
const feed = (artifact: string) => ({
  name: "Take the advisory feed from the feed workflow's run on the default branch",
  env: {
    GH_TOKEN: token, REPO: expr("github.repository"),
    DEFAULT_BRANCH: expr("github.event.repository.default_branch"), FEED_WORKFLOW: feedWorkflow,
    FEED_ARTIFACT: artifact,
  },
  run: lines(
    "set -euo pipefail",
    'if [ -z "$FEED_ARTIFACT" ]; then',
    '  run=$(gh api "repos/$REPO/actions/workflows/$FEED_WORKFLOW/runs?branch=$DEFAULT_BRANCH&status=success&per_page=20" \\',
    "    | jq -r --arg repo \"$REPO\" '[.workflow_runs[] | select(.head_repository.full_name == $repo and (.event == \"schedule\" or .event == \"workflow_dispatch\"))][0].id // empty')",
    '  [ -n "$run" ] || { echo "No successful run of the feed workflow on the default branch."; exit 1; }',
    '  FEED_ARTIFACT=$(gh api "repos/$REPO/actions/runs/$run/artifacts" \\',
    "    | jq -r --arg name " + JSON.stringify(feedArtifact) + " '[.artifacts[] | select(.name == $name and .expired == false)][0].id // empty')",
    "fi",
    'printf \'%s\' "$FEED_ARTIFACT" | grep -Eqx \'[0-9]{1,20}\' || { echo "No feed artifact."; exit 1; }',
    'digest=$(gh api "repos/$REPO/actions/artifacts/$FEED_ARTIFACT" --jq .digest)',
    'gh api "repos/$REPO/actions/artifacts/$FEED_ARTIFACT/zip" > "$RUNNER_TEMP/feed.zip"',
    '[ "sha256:$(sha256sum "$RUNNER_TEMP/feed.zip" | cut -d\' \' -f1)" = "$digest" ] || { echo "The feed artifact does not match its digest."; exit 1; }',
    'mkdir -p "$RUNNER_TEMP/feed" "$RUNNER_TEMP/store" "$RUNNER_TEMP/reviews"',
    'unzip -o -q "$RUNNER_TEMP/feed.zip" feed.json -d "$RUNNER_TEMP/feed"',
    'echo "artifact=$FEED_ARTIFACT" >> "$GITHUB_OUTPUT"',
  ),
});

/**
 * The pull request as Git objects only. No file of it is written to disk: HEAD is pointed at its head commit
 * without a checkout, and the evaluator reads objects.
 */
const objects = {
  name: "Fetch the pull request as Git objects, with no checkout",
  env: {
    GH_TOKEN: token, REPO: expr("github.repository"), SERVER: expr("github.server_url"),
    BASE_SHA: pr("base.sha"), HEAD_SHA: pr("head.sha"),
  },
  run: lines(
    "set -euo pipefail",
    'git init -q "$RUNNER_TEMP/pr"',
    'cd "$RUNNER_TEMP/pr"',
    'auth=$(printf \'x-access-token:%s\' "$GH_TOKEN" | base64 -w0)',
    'git -c "http.extraheader=AUTHORIZATION: basic $auth" fetch -q --no-tags "$SERVER/$REPO.git" "$BASE_SHA" "$HEAD_SHA"',
    'git update-ref --no-deref HEAD "$HEAD_SHA"',
  ),
};

const evaluatorEnv = {
  ARCANE_SECURITY_REPOSITORY: expr("github.repository_id"),
  ARCANE_SECURITY_FEED: expr("runner.temp") + "/feed/feed.json",
  ARCANE_SECURITY_STORE: expr("runner.temp") + "/store",
  ARCANE_SECURITY_REVIEWS: expr("runner.temp") + "/reviews",
  BASE_SHA: pr("base.sha"), HEAD_SHA: pr("head.sha"), PR: pr("number"),
};
// The branch name is the author's text. A fixed name built from the number stands in for it.
const readiness = 'spell security readiness --base "$BASE_SHA" --head "$HEAD_SHA" --branch "pull-$PR"';

function evaluate() {
  return {
    name: "Security gate: evaluate",
    "runs-on": "ubuntu-latest",
    "timeout-minutes": 15,
    permissions: { contents: "read", actions: "read" },
    outputs: Object.fromEntries(["binding", "scope", "blockers", "review", "threat_model", "ci_changed"]
      .map(name => [name, expr("steps.decide.outputs." + name)])
      .concat([["access", expr("steps.access.outputs.access")], ["feed", expr("steps.feed.outputs.artifact")]])),
    steps: [
      install,
      { id: "feed", ...feed("") },
      objects,
      {
        id: "access",
        name: "Ask GitHub for the author's permission on this repository",
        env: { GH_TOKEN: token, REPO: expr("github.repository"), AUTHOR: pr("user.login"), AUTHOR_TYPE: pr("user.type") },
        // Never the event's association field: the maintainer's own pull requests report CONTRIBUTOR there.
        run: lines(
          "set -uo pipefail",
          "access=outside",
          'if [ "$AUTHOR_TYPE" = User ] && printf \'%s\' "$AUTHOR" | grep -Eqx \'[A-Za-z0-9-]{1,39}\'; then',
          '  permission=$(gh api "repos/$REPO/collaborators/$AUTHOR/permission" --jq .permission 2>/dev/null || true)',
          '  case "$permission" in admin|maintain|write) access=write ;; esac',
          "fi",
          'echo "access=$access" >> "$GITHUB_OUTPUT"',
          'echo "Author access: $access"',
        ),
      },
      {
        id: "decide",
        name: "Evaluate the change",
        "working-directory": expr("runner.temp") + "/pr",
        env: { ...evaluatorEnv, ACCESS: expr("steps.access.outputs.access") },
        run: lines(
          "set -uo pipefail",
          "result=$(" + readiness + " || true)",
          "binding=$(jq -r '.binding // empty' <<<\"$result\")",
          "scope=$(jq -r '.scope // empty' <<<\"$result\")",
          "blockers=$(jq -r '(.blockers // [\"unavailable\"]) | join(\",\")' <<<\"$result\")",
          "ci_changed=$(jq -r '.ci_definition_changed // 0' <<<\"$result\")",
          'printf \'%s\' "$binding" | grep -Eqx \'[0-9a-f]{64}\' || { echo "The evaluator returned no binding."; exit 1; }',
          'printf \'%s\' "$scope" | grep -Eqx \'none|focused|full\' || { echo "Scope rejected."; exit 1; }',
          'printf \'%s\' "$blockers" | grep -Eqx \'([a-z-]+(,[a-z-]+)*)?\' || { echo "Blockers rejected."; exit 1; }',
          'printf \'%s\' "$ci_changed" | grep -Eqx \'[0-9]{1,6}\' || { echo "Count rejected."; exit 1; }',
          "# The review runs only when nothing but the review, and the approval of a CI definition change, is missing.",
          "review=false",
          'case ",$blockers," in *,review-required,*)',
          '  rest=$(printf \'%s\' "$blockers" | tr \',\' \'\\n\' | grep -Evx \'review-required|ci-approval-required\' || true)',
          '  if [ -z "$rest" ] && [ "$ACCESS" = write ]; then review=true; fi ;;',
          "esac",
          "# The threat model's path comes from the evidence file. Anything but a plain path is replaced.",
          "model=$(jq -r '.model.path // \"generic\"' \"$ARCANE_SECURITY_STORE/pr-$binding.json\" 2>/dev/null || echo generic)",
          'printf \'%s\' "$model" | grep -Eqx \'[A-Za-z0-9._/-]{1,200}\' || model=generic',
          '{ echo "binding=$binding"; echo "scope=$scope"; echo "blockers=$blockers"; echo "review=$review";',
          '  echo "threat_model=$model"; echo "ci_changed=$ci_changed"; } >> "$GITHUB_OUTPUT"',
          'echo "scope=$scope blockers=$blockers review=$review"',
          'if [ "$ACCESS" != write ]; then',
          '  echo "::notice::The author has no write access here. The deterministic checks ran. The security review of this pull request needs the maintainer."',
          "fi",
          'if [ "$ci_changed" != 0 ]; then',
          "  {",
          '    echo "### This pull request changes the CI definition"',
          '    echo "It needs the maintainer\'s approval for this head commit. Changed paths (at most 50):"',
          "    # A path is text the author chose: cut to plain characters and shown as code.",
          "    jq -r '.ci_definition[:50][]' \"$ARCANE_SECURITY_STORE/pr-$binding.json\" | tr -c 'A-Za-z0-9._/\\n-' '?' | cut -c1-200 | sed 's/^/- `/; s/$/`/'",
          '  } >> "$GITHUB_STEP_SUMMARY"',
          "fi",
        ),
      },
    ],
  };
}

const answerCheck = {
  id: "check",
  name: "Check the answer, publish the findings, pass on six values",
  env: {
    GH_TOKEN: token, REPO: expr("github.repository"), HEAD_SHA: pr("head.sha"), PR: pr("number"),
    ANSWER: expr("steps.review.outputs.answer"), DEMANDED: expr("needs.evaluate.outputs.scope"),
  },
  // Nothing of the answer is printed. A refused, missing or empty answer becomes `incomplete`, never `pass`.
  run: lines(
    "set -uo pipefail",
    'printf \'%s\' "$ANSWER" > "$RUNNER_TEMP/answer.json"',
    'if values=$(spell security review check --answer "$RUNNER_TEMP/answer.json" --sarif-out "$RUNNER_TEMP/findings.sarif" \\',
    '    --root pr-head --commit "$HEAD_SHA" --ref "refs/pull/$PR/head" --upload-out "$RUNNER_TEMP/upload.json" 2>/dev/null) \\',
    '    && [ -n "$values" ]; then',
    '  gh api -X POST "repos/$REPO/code-scanning/sarifs" --input "$RUNNER_TEMP/upload.json" > /dev/null \\',
    '    || { echo "The findings could not be published."; exit 1; }',
    '  printf \'%s\\n\' "$values" >> "$GITHUB_OUTPUT"',
    "else",
    '  { echo "verdict=incomplete"; echo "scope=$DEMANDED"; echo "critical=0"; echo "high=0"; echo "medium=0"; echo "low=0"; } >> "$GITHUB_OUTPUT"',
    '  echo "The answer was missing or refused. Recorded as incomplete."',
    "fi",
  ),
};

function review(reviewer: Reviewer) {
  const secret = reviewer === "claude" ? "CLAUDE_CODE_OAUTH_TOKEN" : "OPENAI_API_KEY";
  const key = expr("secrets." + secret);
  const model = reviewer === "claude" ? [
    {
      id: "model",
      name: "Review",
      uses: actions.claude,
      with: {
        claude_code_oauth_token: key,
        github_token: token,
        display_report: "false",
        show_full_output: "false",
        prompt: expr("steps.contract.outputs.prompt"),
        claude_args: lines(
          "--add-dir pr-head",
          "--permission-mode default",
          // No project settings: the repository's own commands and rules are not offered to the reviewer.
          "--setting-sources user",
          '--allowedTools "' + allowedTools.join(",") + '"',
          '--disallowedTools "' + deniedTools.join(",") + '"',
          "--max-turns 40",
          "--json-schema '" + expr("steps.contract.outputs.schema") + "'",
        ),
      },
    },
    { id: "review", name: "Take the structured answer", env: { ANSWER: expr("steps.model.outputs.structured_output") },
      run: answerOutput },
  ] : [
    {
      id: "model",
      name: "Review",
      uses: actions.codex,
      with: {
        "openai-api-key": key,
        "prompt-file": expr("runner.temp") + "/prompt.md",
        "output-schema-file": ".arcane/security/review-answer.schema.json",
        "safety-strategy": "read-only",
      },
    },
    { id: "review", name: "Take the structured answer", env: { ANSWER: expr("steps.model.outputs.final-message") },
      run: answerOutput },
  ];
  return {
    name: "Security gate: review",
    needs: "evaluate",
    if: "needs.evaluate.outputs.review == 'true'",
    "runs-on": "ubuntu-latest",
    "timeout-minutes": 30,
    // Limited to the default branch in the repository's settings. It holds the model token and nothing else.
    environment: reviewEnvironment,
    permissions: { contents: "read", "pull-requests": "read", "security-events": "write" },
    outputs: Object.fromEntries(["verdict", "scope", "critical", "high", "medium", "low"]
      .map(name => [name, expr("steps.check.outputs." + name)])),
    steps: [
      { name: "Check out the target branch (the trusted side)", uses: actions.checkout,
        with: { ref: pr("base.sha"), "persist-credentials": false } },
      { name: "Fetch the pull request as data", uses: actions.checkout,
        with: { ref: pr("head.sha"), path: "pr-head", "persist-credentials": false } },
      {
        name: "Say whether the token arrived, without printing it",
        env: { TOKEN: key },
        run: lines(
          'if [ -z "$TOKEN" ]; then echo "token_present=false"; exit 1; fi',
          'echo "token_present=true"',
          'case "$TOKEN" in sk-ant-oat*) echo "token_kind=subscription" ;; sk-ant-api*) echo "token_kind=api_key" ;; sk-*) echo "token_kind=key" ;; *) echo "token_kind=unrecognised" ;; esac',
          'case "$TOKEN" in *[[:space:]]*) echo "token_has_whitespace=true"; exit 1 ;; *) echo "token_has_whitespace=false" ;; esac',
        ),
      },
      install,
      {
        id: "contract",
        name: "Fill the reviewer's prompt from the target branch",
        env: {
          GH_TOKEN: token, REPO: expr("github.repository"), PR: pr("number"),
          BASE_SHA: pr("base.sha"), HEAD_SHA: pr("head.sha"),
          DEMANDED: expr("needs.evaluate.outputs.scope"), MODEL: expr("needs.evaluate.outputs.threat_model"),
        },
        run: lines(
          "set -euo pipefail",
          "# The list of changed files is data for the reviewer. It sits outside the pull request's directory.",
          "mkdir -p review-input",
          'gh api --paginate "repos/$REPO/pulls/$PR/files?per_page=100" --jq \'.[].filename\' > review-input/changed-files.txt',
          "prompt=$(cat .arcane/security/review-prompt.md)",
          "prompt=${prompt//'{{pull_request_dir}}'/pr-head}",
          'prompt=${prompt//\'{{base_sha}}\'/$BASE_SHA}',
          'prompt=${prompt//\'{{head_sha}}\'/$HEAD_SHA}',
          "prompt=${prompt//'{{changed_files}}'/review-input/changed-files.txt}",
          'prompt=${prompt//\'{{scope}}\'/$DEMANDED}',
          'prompt=${prompt//\'{{threat_model}}\'/$MODEL}',
          'printf \'%s\\n\' "$prompt" > "$RUNNER_TEMP/prompt.md"',
          'mark="ARCANE_$(od -An -N16 -tx1 /dev/urandom | tr -d \' \\n\')"',
          '{ echo "prompt<<$mark"; printf \'%s\\n\' "$prompt"; echo "$mark";',
          '  echo "schema=$(jq -c . .arcane/security/review-answer.schema.json)"; } >> "$GITHUB_OUTPUT"',
        ),
      },
      ...model,
      answerCheck,
    ],
  };
}

// The answer is passed between steps as an output, never echoed.
const answerOutput = lines(
  'mark="ARCANE_$(od -An -N16 -tx1 /dev/urandom | tr -d \' \\n\')"',
  '{ echo "answer<<$mark"; printf \'%s\\n\' "$ANSWER"; echo "$mark"; } >> "$GITHUB_OUTPUT"',
);

function gate(reviewer: Reviewer) {
  return {
    name: gateCheckName,
    needs: ["evaluate", "review"],
    // Runs whatever happened before it: this job's result is the required check.
    if: "always()",
    "runs-on": "ubuntu-latest",
    "timeout-minutes": 15,
    permissions: { contents: "read", actions: "read", "pull-requests": "write" },
    steps: [
      {
        name: "Stop when the evaluation did not finish",
        if: "needs.evaluate.result != 'success'",
        run: 'echo "The evaluation did not finish, so nothing can be decided."\nexit 1\n',
      },
      install,
      feed(expr("needs.evaluate.outputs.feed")),
      objects,
      {
        id: "record",
        name: "Record the review's outcome",
        if: "needs.evaluate.outputs.review == 'true'",
        "working-directory": expr("runner.temp") + "/pr",
        env: {
          ...evaluatorEnv, BINDING: expr("needs.evaluate.outputs.binding"), DEMANDED: expr("needs.evaluate.outputs.scope"),
          ACCESS: expr("needs.evaluate.outputs.access"), RUN: expr("github.run_id"), RESULT: expr("needs.review.result"),
          VERDICT: expr("needs.review.outputs.verdict"), SCOPE: expr("needs.review.outputs.scope"),
          CRITICAL: expr("needs.review.outputs.critical"), HIGH: expr("needs.review.outputs.high"),
          MEDIUM: expr("needs.review.outputs.medium"), LOW: expr("needs.review.outputs.low"),
        },
        // A review job that failed, was cancelled or gave no verdict is recorded as incomplete.
        run: lines(
          "set -uo pipefail",
          'if [ "$RESULT" != success ] || ! printf \'%s\' "$VERDICT" | grep -Eqx \'pass|fail|incomplete\'; then',
          "  VERDICT=incomplete; SCOPE=$DEMANDED; CRITICAL=0; HIGH=0; MEDIUM=0; LOW=0",
          "fi",
          'spell security review record --base "$BASE_SHA" --head "$HEAD_SHA" --branch "pull-$PR" --pr "$PR" \\',
          '  --binding "$BINDING" --scope "$SCOPE" --verdict "$VERDICT" --counts "$CRITICAL,$HIGH,$MEDIUM,$LOW" \\',
          '  --author-access "$ACCESS" --tool ' + reviewer + ' --place ci --reviewer "$RUN" \\',
          '  --ledger-out "$RUNNER_TEMP/ledger.json" || echo "The outcome could not be recorded."',
        ),
      },
      {
        name: "Post the counts-only record on the pull request",
        if: "needs.evaluate.outputs.review == 'true'",
        env: { GH_TOKEN: token, REPO: expr("github.repository"), PR: pr("number") },
        // The record holds enumerated values and counts. No text from the model or the pull request is in it.
        run: lines(
          "set -uo pipefail",
          '[ -s "$RUNNER_TEMP/ledger.json" ] || exit 0',
          "jq -n --rawfile record \"$RUNNER_TEMP/ledger.json\" '{body: (\"<!-- arcane-security-review -->\\n```json\\n\" + $record + \"```\\n\")}' \\",
          '  | gh api -X POST "repos/$REPO/issues/$PR/comments" --input - > /dev/null || echo "The record could not be posted."',
        ),
      },
      {
        name: "Decide",
        "working-directory": expr("runner.temp") + "/pr",
        env: { ...evaluatorEnv, ACCESS: expr("needs.evaluate.outputs.access") },
        run: lines(
          "set -uo pipefail",
          "result=$(" + readiness + ")",
          "status=$?",
          "jq -r '\"ready=\\(.ready) scope=\\(.scope) blockers=\\((.blockers // []) | join(\",\"))\"' <<<\"$result\"",
          'if [ "$ACCESS" != write ]; then',
          '  echo "The author has no write access here. The security review of this pull request needs the maintainer."',
          "fi",
          'exit "$status"',
        ),
      },
    ],
  };
}

const header = (reviewer: Reviewer, cli: string) => [
  "Arcane's hosted pull request gate. Printed by `spell security template github-pr-hosted --reviewer " + reviewer + "`.",
  "Printing it installs nothing. Before it can work, the repository needs:",
  "  1. This file on the default branch. It runs from there, never from a pull request.",
  "  2. An Actions policy that allows the pull_request_target event for this one file.",
  "  3. An environment named `" + reviewEnvironment + "`, limited to the default branch, holding the secret "
    + (reviewer === "claude" ? "CLAUDE_CODE_OAUTH_TOKEN." : "OPENAI_API_KEY."),
  "  4. The feed workflow (`" + feedWorkflow + "`) with a successful run on the default branch in the last 24 hours.",
  "  5. The job `" + gateCheckName + "` as a required check, once you have seen it work.",
  "It installs " + cli + " from npm. That version must be published.",
  ...(reviewer === "codex" ? [
    "The codex reviewer needs an OpenAI API key, which is billed per use. It is not covered by a subscription.",
    "Arcane has not run this variant. Its review step follows the action's documentation only.",
  ] : []),
  "The evaluate and gate jobs hold no secret and no environment. Only the review job holds the model token.",
  "The pull request is read as Git objects or as files in `pr-head`. Nothing from it is executed.",
].map(line => "# " + line).join("\n") + "\n";

/** The workflow document for the given reviewer, pinned to the given CLI version. */
export function hostedGateTemplate(reviewer: Reviewer, version: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid version");
  const cli = "arcane-cli@" + version;
  return header(reviewer, cli) + stringify({
    name: "Security review gate",
    on: { pull_request_target: { types: ["opened", "reopened", "synchronize", "ready_for_review"] } },
    permissions: {},
    concurrency: { group: "security-gate-" + pr("number"), "cancel-in-progress": true },
    env: { ARCANE_CLI: cli },
    jobs: { evaluate: evaluate(), review: review(reviewer), gate: gate(reviewer) },
  }, { lineWidth: 0, aliasDuplicateObjects: false });
}
