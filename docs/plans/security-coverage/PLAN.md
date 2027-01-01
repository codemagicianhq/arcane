# Security coverage rollout

## 1. Local inventory (implemented)

From the root of a Git checkout with a commit, run `spell security inventory`. This explicitly walks regular directories except Git metadata and installed Node modules. It treats each package.json as a candidate, including hidden, archived and nested projects. It records adjacent npm, shrinkwrap, Yarn, pnpm and Bun locks independently. It never runs the inventoried packages or sends their contents to a registry.

In an initialized project, `spell state --json` includes the cached security summary. `spell status` displays the same counts for changes requiring attention or gaps and stays quiet on checked results. Session opening reads the state field. A missing field means unknown coverage. The existing CLI version lookup is independent.

- **Skipped** means a manifest has a local lock but no advisory audit ran.
- **Unlocked** means no adjacent lock was found. Workspace membership and inherited locks still need resolution.
- **Failed** includes unreadable directories or inputs, invalid JSON objects, orphan locks and cache errors. Counts can include failures outside package roots.
- **Stale** means the inventory is at least 24 hours old, has a future timestamp, or the checkout revision, branch, inventory version or a known input changed. Counts describe the previous inventory.
- **Missing** means no local snapshot. Every other partial result remains incomplete. Successful inventory exit means collection succeeded. It cannot authorize a PR.

A private per-checkout index under the user's cache directory stores relative filenames, SHA-256 digests, file metadata and an opaque revision key. Only counts, inventory time and status enter the security summary. A refresh marks the prior result failed before collecting. Startup checks local Git identity and metadata for recorded inputs and directories. A directory metadata change can signal a new manifest or lock. It conservatively marks the cache stale even when an unrelated file was added. It does no directory walk, content hashing of project files, install, scanner, model or network work for security. Refresh explicitly after adding new files or roots. File metadata is a freshness hint. Rehash and rediscover before any readiness decision.

This slice does not validate lock consistency, resolve workspaces, follow symlinks, distinguish competing locks, inventory other ecosystems or evaluate advisories. The framework source checkout retains its existing manifest requirement for status and state.

## 2. Local checks and inactive provider templates (implemented)

Run from a committed checkout root. The check commands use an approved offline feed. They never install project dependencies or send package names to registries. The templates print YAML or cron text to stdout only. No workflow, pipeline, branch policy, scheduler or notification service is installed.

| Command | Result |
| --- | --- |
| `spell security template local` | Render opt-in daily and weekly cron entries using local time. Supply an absolute `ARCANE_SECURITY_ROOT`, a trusted PATH and the runner inputs below. The guard checks `ARCANE_SECURITY_BRANCH` (default main) without fetching or switching. |
| `spell security report` | [View private reports](REPORTS.md), compare reviews and browse decision history outside the checkout. |
| `spell security evidence` | Inspect the latest matching report as sanitized counts and protected per-root references. Reject changed evidence or a mismatched revision. |
| `spell security check daily` | Rediscover all roots and reread the feed even when locks are unchanged. Check production, development and transitive npm lock entries. |
| `spell security check weekly` | Repeat the audit, compare direct upgrades and scan the current checkout for common code and secret patterns. |
| `spell security template github` | Render a GitHub Actions workflow with read-only contents permission and checkout credential persistence disabled. |
| `spell security template azure` | Render an Azure Pipelines definition with credential persistence disabled and both schedules set to always run. Use a read-only checkout identity. |

Both provider templates target main for dependency pushes and use 04:17 UTC daily and Monday 05:47 UTC weekly. GitHub schedules run on the default branch. Azure selects weekly runs by the schedule display name. Both require a trusted isolated agent with the security CLI preinstalled on its trusted search path. Restrict agents to the intended repository and protected branch, serialize access to each evidence store and keep credentials unavailable to checkout code. No fork or PR execution is configured.

### Runner inputs and evidence

Set two absolute paths outside the checkout in the agent environment. Use the same inputs for manual local runs. Never commit private feed data.

- `ARCANE_SECURITY_FEED` points to a JSON file supplied by an approved mirror. Refresh the mirror independently before running checks. A missing, malformed, future or 24-hour-old feed fails coverage. A package missing from the feed is unknown, including private packages.
- `ARCANE_SECURITY_STORE` points to a protected persistent directory dedicated to one repository and branch. The latest daily and weekly reports contain root-relative locations, input hashes, an opaque revision key, package versions, severity, fixes, upgrade candidates and rule locations. Access to these files must be restricted. Do not publish them as public build artifacts.

The feed contains a UTC ISO timestamp in `generated_at` and a `packages` object keyed by npm name. Each entry supplies a complete `versions` array of version strings and an explicit `advisories` array. Each advisory requires an identifier `id`, a semver `range`, `severity` (low, moderate, high or critical) and `fixed` (version or null). Empty advisory arrays mean the mirror checked that package. Feed trust and completeness are operator responsibilities. The runner does not supply a mirror service.

For MCP configuration in .mcp.json or mcp.json, pinned and unpinned npx specifiers are identified without execution. In the feed, an optional `estimates` map uses the npx package specifier as key and a list of name/version objects for the tool and its resolved dependencies as value. Never execute the tool. Estimated or unresolved servers remain gaps even when advisory matches are found.

The runner groups advisories by identifier across roots and records affected versions and scope. Daily and weekly runs share a protected fingerprint list to suppress repeated dependency notices. A daily run retains the last weekly code and secret fingerprints. Changes to severity, affected scope or fixes produce a new notice. The CLI prints counts only. A nonzero exit indicates findings or incomplete coverage even on repeats. No external messages are sent. A local refresh replaces the last cached summary for this checkout. By default evidence stays local. [Configure coordinated recovery](RECOVERY.md) to let explicit checks verify signed weekly results from another computer or a hosted runner.

Checks refuse concurrent writers to the same protected store. Use a single CLI version per store. Daily audits preserve unresolved weekly findings and gaps, including partial counts from an interrupted scan. In local-only mode a later attempt cannot clear another attempt’s warning. In coordinated mode only an exact signed match can clear a bound request. The latest summary can refer to an older weekly report. Inspect the timestamp and scope before acting on it. A job that never starts needs an external monitor.

### Review a locked MCP launcher

A repository-root `.mcp.json` or `mcp.json` can name a Node server with `"command": "node"` and `"args": ["tools/example/launch.mjs"]`. Review the configuration, environment, arguments and launcher independently. Confirm that it runs only the intended local package binary, without downloads, alternate entry points or unreviewed helpers. The scanner never runs the launcher or verifies the installed files.

Set `ARCANE_SECURITY_MCP_POLICY` to the canonical absolute path of a protected JSON file outside the checkout. Pin its lowercase SHA-256 in `ARCANE_SECURITY_MCP_POLICY_SHA256` through trusted runner settings. Keep both independent of the change under review. Use one rule per server and replace the placeholders with lowercase SHA-256 hashes of the exact file bytes.

```json
[{
  "config": ".mcp.json", "server": "sample", "launcher": "tools/example/launch.mjs",
  "package": "@example/server", "bin": "example-tool", "entry": "lib/start.js",
  "configSha256": "<configuration hash>", "launcherSha256": "<launcher hash>",
  "manifestSha256": "<adjacent package.json hash>", "lockSha256": "<adjacent package-lock.json hash>"
}]
```

The protected report marks a match as `locked` when the adjacent manifest pins the exact dependency, the npm v3 lock agrees on the version and binary, and all entries use canonical public npm tarballs with SHA-512 integrity metadata. Only a successful dependency audit of that root changes the tool to `audited`. Advisories still count. Missing approvals, changed files and incomplete dependency evidence leave a gap. Invalid policy paths or digest mismatches fail the check.

Daily and weekly runs use checkout bytes. PR readiness uses committed bytes and binds the policy digest to the review. Review any changed inputs before updating the pins. Rerun after a policy change because startup displays cached evidence without reading the external policy.

### Prepare an export for independent approval

Run `spell security prepare-export` manually in a trusted environment. This is the networked step. Existing inventory, daily, weekly and readiness checks remain offline. No schedule or feed is installed. Use a trusted CLI build and a protected directory outside any checkout. Keep exports, credentials, catalog files and their digests out of version control and public logs.

1. Have a trusted maintainer review a UTF-8 JSON catalog of explicitly public package names, including transitive dependencies. A minimal synthetic example is `{"publicPackages":["sample","@sample/widget"]}`. Do not use real private names or derive requests automatically from a checkout. The public registry sees each requested name. A digest verifies exact bytes but cannot determine whether a name is public. Supply private metadata through a separately approved internal mirror.
2. Set `ARCANE_SECURITY_CATALOG` to the absolute catalog path and `ARCANE_SECURITY_CATALOG_SHA256` to its independently approved lowercase SHA-256. Provide `ARCANE_SECURITY_GITHUB_TOKEN` through a protected environment with only the access needed to read public GitHub GraphQL data. Never include credentials in arguments or the catalog. Set `ARCANE_SECURITY_EXPORT` to a **new** absolute filename in the protected directory. Use a filesystem supporting hard links and restrict directory access to operators.
3. Run `spell security prepare-export`. It fetches abbreviated [npm package metadata](https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md) over HTTPS for approved names only. It retrieves npm vulnerability pages from [GitHub GraphQL](https://docs.github.com/en/graphql/reference/queries#securityvulnerabilities) without a package filter and matches them locally. Only GitHub receives the token. No checkout dependency lists, package code or scripts are read or executed.
4. Review the protected candidate and counts. The collector verifies package identities, version metadata, cursor progression, unique records, totals and a repeated first page. It ignores withdrawals, rejects unreviewed matching entries and retains reviewed matches only. Straightforward ranges retain their known fix. Complex ranges enumerate affected registry versions and omit an inferred fix. The oldest HTTP response date bounds freshness. The export records the catalog digest and upstream row count. A complete scan of a nonempty source may yield zero matches for a scoped catalog. This does not imply coverage for other packages.
5. Success returns `awaiting-approval`, counts, the source time and a candidate SHA-256. An independent operator must verify the scope, coverage, freshness and digest of the actual file before conveying the approved digest through a trusted channel. Never automatically pipe the collector's digest into the importer. Use the approved file and digest in the offline step below. A collection error, rate limit, redirect, source change or count mismatch requires a fresh run. Never reuse an old result as evidence of a successful refresh.
   - **Amended by ARC-069.** The independent check may be a second collection instead of a person. `spell security refresh-feed agree --a <candidate> --b <candidate>` compares two candidates collected by separate runs. They agree when each file matches the digest in its name, both name the same catalog digest, and they hold the same packages, the same versions of each and the same advisories (identifier, range, severity, fix), with both sources under 24 hours old and within one hour of each other. Only collection times may differ. On agreement it prints the digest of candidate A, which may then be promoted. On any difference it exits 1 and prints a category and counts, never a package name. The same file offered twice, or a copy of it, is refused. Agreement shows that one run's output was not altered afterwards and that a passing upstream response did not skew it. It does not show that the collector is correct, or that npm and GitHub served true data: both runs share the same code and the same sources. A person still approves any change to the catalog of package names.

The collector supports up to 10,000 unique lowercase public npm names and 500,000 upstream rows. Requests time out after 30 seconds and decoded responses are capped at 32 MiB each. A paginated API cannot guarantee a transactional snapshot. The collector checks for drift and the approver remains responsible for source completeness. The converter also accepts separately prepared mirror exports.

### Reuse a local GitHub CLI login

For interactive collection, use `spell security refresh-feed prepare --github-cli` or `spell security prepare-export --github-cli` with the same approved catalog and protected paths. Use a trusted PATH with GitHub CLI installed. Check `gh auth status --hostname github.com` first and sign in with `gh auth login --hostname github.com` if needed. Unset `ARCANE_SECURITY_GITHUB_TOKEN` when using this option.

The collector requests the active github.com credential from the default GitHub CLI configuration without prompting. It ignores ambient GitHub token and host overrides. The credential stays in memory and is sent only to GitHub GraphQL. A local login may carry broader permissions than a dedicated collector token. Keep using a restricted credential for unattended jobs. Promotion does not accept this flag or need GitHub credentials. Freshness and independent approval requirements still apply.

### Refresh a trusted feed in two jobs

Use a trusted installation outside the checkout. These commands are inert until invoked. They do not register jobs. Use the same independently approved catalog and catalog SHA-256 in both jobs. Set `ARCANE_SECURITY_INBOX` to an existing protected absolute directory outside the checkout on a filesystem that supports hard links. Keep the live feed in a separate directory writable only by the promoter.

1. Run `spell security refresh-feed prepare` with the collector credentials and catalog settings above. This replaces the manual choice of export filename. It stages a complete candidate named by its SHA-256 followed by `.json`. A successful job reports `awaiting-approval`. It cannot authorize checks. Keep the result private.
2. Review the candidate as above. Deliver the independently approved digest to the offline promotion job as `ARCANE_SECURITY_EXPORT_SHA256`. Keep the collector token out of this job. Give it read-only access to the inbox and set `ARCANE_SECURITY_FEED` to the absolute live filename.
3. Run `spell security refresh-feed promote`. It selects only the approved file, verifies its bytes, catalog identity, exact package membership, provenance and freshness, and rejects rollback. Repeating the same approval never extends the source time. Promotion serializes writers with an adjacent lock directory and atomically replaces the feed. After a crash, check that no promoter is running before removing an abandoned lock.
4. Require promotion success before releasing downstream checks. Mount the resulting feed read-only for the runners. Pass the successful promoter’s protected `feed_sha256` result as `ARCANE_SECURITY_FEED_SHA256` to both daily and weekly checks. Require that value in the job before executing the CLI. If set, a mismatch fails coverage even for an otherwise fresh feed. Legacy runs without this optional pin still rely on protected storage. On any failure, alert the operator and stop the run even if an older feed is still readable. Collect early enough for review before the oldest source reaches 24 hours. Retain or expire candidates under the protected store's retention policy. The GitHub and Azure templates only consume the feed.

### Review recurring weekly flags and image assets

With no review configured the weekly check remains strict. Inspect the protected `weekly.json` report and the corresponding files at the scanned revision. Review each entry in `text.findings` and `text.assets` individually. Investigate possible credentials and unsafe code before accepting any exception. Only PNG, JPEG, GIF, ICO and simple WebP (single VP8 or VP8L chunk, no extended container) files with matching signatures are eligible. Decode each proposed image independently and confirm it is a non-source asset. A signature alone cannot establish this. Never approve all results automatically.

Store only the selected `fingerprint` strings as a JSON array in a protected, repository-specific file outside the checkout. Set `ARCANE_SECURITY_WEEKLY_REVIEW` to its absolute path and `ARCANE_SECURITY_WEEKLY_REVIEW_SHA256` to the independently pinned lowercase SHA-256 of the file bytes. Rerun `spell security check weekly`. Missing halves, malformed arrays and changed review files fail the run. To revoke exceptions remove the corresponding entries, repin and rerun. Local daily checks need neither setting. Coordinated daily checks must use the same review file and digest as the weekly producer so their scopes agree.

The weekly command prints separate reviewed counts. Protected evidence retains reviewed findings in `text.reviewed` and image decisions in `text.assets`. Fingerprints bind the relative path and full file bytes, plus the line and rule for findings. Changes reopen review. A renamed or edited image loses its exception. Links, oversized files, other binary formats and unreadable inputs remain gaps. Dependency checks and PR readiness do not use weekly exceptions. The notification history alone never clears a finding.

### Import an approved offline feed

Run `spell security import-feed` from the checkout root on a trusted machine. This is a manual conversion step. It makes no registry requests, installs no tools and creates no schedules. The operator chooses the supplier and verifies its provenance, coverage and refresh process. Never trust a digest from the same unverified download.

1. Have the mirror prepare a UTF-8 JSON object with two keys, `registry` and `advisories`. Each value is an object with `generated_at` (the upstream snapshot time in UTC ending in Z, with seconds or milliseconds), `complete: true`, a positive integer `count` (zero advisory matches are accepted only with scoped collector provenance) and a `records` array of that length. Only mark complete after checking all pages and matching both exports to the intended package set. Keep private data inside the approved environment.
2. For `registry.records`, supply npm package documents with `name` and a `versions` object keyed by every published semver version. Include packages with no advisories. Version metadata values are discarded. For `advisories.records`, supply the matching [GitHub Advisory Database](https://github.com/github/advisory-database) records in [OSV format](https://ossf.github.io/osv-schema/). Include only npm entries. Each active record needs a unique GHSA id, `database_specific.github_reviewed` set to true, a supported `database_specific.severity`, and affected packages present in the registry export. Resolve unreviewed or conflicting records upstream before approving completeness. Withdrawn records are excluded. The converter handles explicit affected versions and ordered SEMVER events including introduced, fixed, last_affected and limit. Only fixed identifies a known fix. Raw npm audit output is unsupported.
3. Set `ARCANE_SECURITY_EXPORT` to the absolute export filename, `ARCANE_SECURITY_EXPORT_SHA256` to the lowercase SHA-256 of the exact bytes supplied separately by the approving authority, and `ARCANE_SECURITY_FEED` to a different absolute filename in an existing protected directory. Keep both files outside the checkout. Only the importer needs write access. Mount the resulting feed read-only for checks.
4. Run the import. Success prints a package count and the older source time. The feed includes the approved digest. A mismatched digest, incomplete count, missing registry record for an affected package, unsupported range, malformed record, future time or snapshot at least 24 hours old fails before replacement. Review a failure immediately. A prior feed remains usable only until its own expiry. Require successful import before running downstream jobs.
5. Run `spell security check daily`, inspect `spell security evidence` and then run the weekly check. Compare audited root counts against inventory. An import verifies supplied bytes and structure. Only the mirror can attest to upstream completeness. An import never grants PR approval.

The lock validator permits an absent peer only when its peer metadata explicitly marks it optional. Installed peers still require matching versions and feed coverage. Root npm overrides support semver replacements globally and under an immediate parent, including version selectors. More complex ancestor chains, aliases and non-semver replacements require separate resolution. Missing required packages remain gaps.

### Scope and gaps

- npm lockfile versions 2 and 3 and shrinkwrap are supported. Unlocked projects, conflicting locks, unsupported formats, workspace links and missing package metadata stay visible. Other ecosystems and full workspace resolution remain future work.
- Weekly upgrades distinguish newer same-major versions satisfying the declared range from new majors. These are candidates, not applied changes.
- Weekly rules inspect checkout text for literal credentials, private keys, token shapes, dynamic evaluation, shell use, unsafe HTML and disabled TLS validation. They are heuristic review flags. They do not provide data-flow analysis or scan Git history. Unreviewed binary files, links and files over 5 MB count as exclusions and prevent complete coverage. Installed modules and Git metadata are outside scope. The cache checks known dependency inputs and revision, so rerun weekly after uncommitted source edits.
- A checked result covers the named checks only. No PR authorization follows. The local schedule is an opt-in template. External delivery of alerts, live provider validation and a real private mirror integration remain outside local verification.

## 3. Revision-bound readiness (implemented locally)

From the source checkout, use `spell security readiness --base <target-sha> --head <source-sha> --branch <source-branch>` with full commit IDs just read from the provider. Both commits must exist locally. The target must be an ancestor of the source. Confirm the current provider IDs again immediately before changing readiness. Recheck after every push, rebase or target update, including documentation-only revisions. Local commit creation remains independent.

The command always refreshes and evaluates the whole repository, from any folder in it. It checks committed Git objects, including nested manifests and lockfiles, rather than local edits. It runs the same dependency rules as the daily check plus secret and static checks on changed files. It considers removed lines when classifying sensitive changes. It never runs a repository script or installs a tool. It emits a sanitized JSON decision with time, coverage, blockers, review scope and protected references. Require both exit zero and `ready: true`. Failure to obtain a decision blocks readiness. Only [a project without the check](#projects-without-the-check) is treated differently. Neither an old report nor an inventory result authorizes a transition.

### Projects without the check

The check is opt-in. In a project that never configured it, the command prints `status: "not-set-up"` with `ready: false`, checks nothing and exits 3. The spells then let the PR go ahead with a one-line note. Exit 3 is still a failure to any script or pipeline that requires exit zero.

The command reports this only when all of the following hold. Otherwise it evaluates the revision and blocks on every gap.

- No environment variable starting with `ARCANE_SECURITY_` is defined, not even an empty one.
- The run does not use `--merge-checkout`. A CI merge check always evaluates.
- No YAML file or Jenkinsfile in the base commit, head commit or checkout runs the security command or names an `ARCANE_SECURITY_` setting. Scripts that a pipeline calls are not followed.
- None of those commits declares the check in `.arcane.json`.

Unreadable commits, configuration or pipelines count as configured, for example in a partial clone that has not fetched them.

Settings live in each machine's environment, so a project that uses the check should also declare it. Commit this once in `.arcane.json`. A machine without the settings then keeps blocking.

```json
{ "security": { "readiness": "required" } }
```

A project configured only through one machine's environment, with no pipeline and no declaration, reads as not set up on every other machine.

### Repositories without packages

A repository with nothing to audit, such as a documentation repository, fails `missing-root-coverage` by default. Declare that it has no packages:

```json
{ "security": { "readiness": "required", "packages": "none" } }
```

The command reads this from the target commit, so a PR cannot exempt itself. The PR that introduces the declaration still blocks and needs a maintainer's decision. The declaration stops applying as soon as the revision contains a submodule or a recognized package file: manifests and lockfiles for Node, Python, Go, Rust, Ruby, PHP, Java, .NET, Swift, Dart, Elixir, Erlang, C++, Perl, Julia, Clojure and Haskell, and Dockerfiles. It cannot recognize every ecosystem, so remove the declaration when the repository gains dependencies. It clears `missing-root-coverage` only. The advisory feed, secret, tool and review checks still block, and the result shows `"packages": "none-declared"`. Daily and weekly checks ignore it.

### Evidence and reviews

Use the same approved feed and protected store as above. Set `ARCANE_SECURITY_REPOSITORY` to the stable provider repository ID. Keep the store and review directory outside the checkout. Use the same repository ID and source branch spelling across local and CI runs. The binding includes the scanner revision, repository identity, branch, base, head, root input hashes, threat model, scope, coverage and findings. Only a digest and counts cross the public boundary. Inspect `pr-<binding>.json` in the protected store for root details and review locations. Do not upload it to public artifacts.

- Resolve the committed threat model using `.arcane.json` keys `security.threat_model` or `threat_model`, then security/threat-model.md and docs/threat-model.md. Missing configuration targets or generic fallback require explicit reviewer acknowledgement.
- Sensitive routes, authentication, file access, subprocesses, external calls, agent permissions and findings require focused review. Broad trust changes require full repository review. These classifications are heuristic. Existing review requirements still apply.
- The public review ledger under `docs/security/reviews/` has its own rule (ARC-068). A change made only of new records that pass the record format at their own path, with or without the index when it equals the generated one, needs no review. Any other change under that folder (a modified or deleted record, a file that is not a valid record, an index that differs from the generated one) requires full review. A valid record changed together with other files is read like any other file. The secret scan still reads every record.
- Authorized human or agent reviewers supply a protected `review-<binding>.json` through a read-only `ARCANE_SECURITY_REVIEWS` mount. Required fields are the exact `binding`, nonempty `reviewer`, UTC ISO `reviewed_at` less than 24 hours old, `scope` of focused or full, `complete` true and `verdict` pass. Set `generic_reviewed` true only after covering a missing model. Rerun the command after review. The evaluator cannot issue a review. Reviewer identity depends on trusted storage permissions. There is no signature service.
- `spell security review record` writes that file from enumerated values and counts only: `--pr`, `--binding`, `--scope`, `--verdict` (`pass`, `fail`, `incomplete` or `overridden`), `--counts` as four whole numbers, `--author-access`, `--tool`, `--place`, `--reviewer` and `--ledger-out`, with the same `--base`, `--head`, `--branch` and settings as the readiness command. It runs the evaluator first and refuses, writing nothing, unless the binding is the evaluator's for this change, the scope is at least the one demanded, every value matches its pattern and `ARCANE_SECURITY_REVIEWS` is an existing folder outside the checkout. It also writes the public ledger record (ARC-068) to `--ledger-out`. A `fail` or `incomplete` verdict is recorded and clears nothing. `overridden` needs `--override-reason false-positive` or `accepted-risk`, clears the review for that binding only, and is refused while any blocker other than `review-required` is present. The command checks values, not authority: whoever can write to the reviews folder can record a verdict, so that folder's permissions remain the control.
- A project may declare the paths that define its CI as `security.ci_definition` in the manifest (ARC-071). The list is read from the target commit. A pull request that touches a declared path, or the manifest, is reviewed at full scope and carries the blocker `ci-approval-required` until `spell security review record --ci-approved` records the maintainer's approval for that binding. The approval clears nothing else. With no list declared, nothing changes.
- An automated reviewer is given `.arcane/security/review-prompt.md` and must answer with one JSON object matching `.arcane/security/review-answer.schema.json`: a verdict, the scope it covered, counts and a list of findings (severity, path, line, title, detail). `spell security review check --answer <file> --sarif-out <file>` is the only reader of that answer. It refuses an answer that does not match exactly, recomputes the four counts from the findings and ignores the stated ones, records a stated `pass` with a critical or high finding as `fail`, makes each path relative and refuses one that leaves the repository, and reduces each finding's text to plain words: links are removed, markup, mentions, references and control characters are dropped, the title is cut to 120 characters and the detail to 600. It writes the findings as SARIF 2.1.0 and prints six lines only (`verdict=`, `scope=` and one per severity), nothing else of the answer. With `--commit`, `--ref` and `--upload-out` it also writes the request body for GitHub's code scanning upload; sending it is the workflow's step. Cleaning limits what published text can do. It does not make the text true.
- Secrets, high or critical advisories, missing roots, unsupported or unlocked dependencies, missing private coverage, stale feeds and unscanned changes block readiness independently of review. This Node pilot blocks repositories without supported package coverage, except those that [declare no packages](#repositories-without-packages). Binary or oversized changes, unavailable Git objects and unsupported tree entries can require manual remediation. No review overrides a failed check.

### Local acceptance checks

| Requirement | Regression coverage |
| --- | --- |
| Independent and unlocked roots, archives, malformed inputs, links, missing metadata, cache expiry and isolation | `test/security-inventory.test.ts` and `test/security-check.test.ts` |
| Fresh advisories with unchanged locks, shared IDs and severity changes, estimates, notification suppression and evidence integrity | `test/security-check.test.ts` |
| Daily, weekly, local and PR definitions, authorized review scope, missing coverage, changed bases, rebases and synthetic merge parents | `test/security-check.test.ts` and `test/security-readiness.test.ts` |
| Plain-language findings, clean reporting, incomplete coverage and review fields | `test/security-inventory.test.ts` and `test/prompt-diagram-emission.test.ts` |
| Projects without the check, partial settings, declarations, pipelines and repositories without packages | `test/security-not-set-up.test.ts` |
| Canonical fragments, self-hosted copies and generated client wrappers | `npm run check:self-host-parity` |

All examples use synthetic data. These tests exercise the local evaluator and templates. They cannot confirm hosted policy enforcement, the completeness of an upstream advisory mirror or reviewer identity.

### Provider integration

`spell security template github-pr` and `spell security template azure-pr` print separate, unscheduled definitions. Both check the two parents of a detached synthetic merge against the target and source commits. GitHub uses the pull request event including synchronization without path filters. Azure Repos needs a required build-validation branch policy on every source update with immediate expiry when the target changes. Azure uses the validated merge's first parent and the provider source ID. Require an up-to-date target on GitHub as well.

`spell security template github-pr-hosted --reviewer <claude|codex>` prints the hosted gate: one workflow for GitHub-hosted runners that runs from the default branch under `pull_request_target`, in four jobs. `evaluate` and the job named `Security review gate` hold no secret and read the pull request as Git objects with no checkout. `review` runs in the environment `security-review`, which holds the model token, with read and search tools only, and reads the pull request as files in a separate directory. `approve` exists for a change to the declared CI definition (ARC-071): it is skipped unless a declared path changed and the review passed, waits in the environment `security-approval` for the maintainer, holds no secret, runs nothing of the pull request, and fails unless GitHub shows an approval of that run for that environment, so an environment nobody protects approves nothing. Only its success makes the gate pass `--ci-approved`. A rejected or absent approval records the review with `ci_definition` `unapproved` and the check stays red. No label is read. The file's first lines list what a repository needs before it can work. It installs the CLI version that printed it from npm, so that version must be published. An author without write access gets the deterministic checks and a red check that says the review needs the maintainer. The base commit must be an ancestor of the head: a branch behind its target is refused until it is updated. Not yet run on GitHub by Arcane; the `codex` variant follows that action's documentation only.

`spell security template github-feed --catalog <path>` prints the feed refresh that the hosted gate reads: a workflow on a schedule and on manual start, saved as `.github/workflows/security-feed.yml`. Two jobs each collect the advisory data on their own runner, and a third publishes the feed as the artifact `security-feed` only when `refresh-feed agree` finds the two collections equal. It holds no secret beyond the run's own token, writes nothing to the repository and needs no store. The catalog of public package names is a file on the default branch, named in the manifest as `security.feed_catalog`; a pull request that changes that file is reviewed in full. The gate takes the feed only from a successful scheduled or manual run of that workflow on this repository's default branch. The two jobs run the same code against the same sources, so agreement shows the collection was repeatable, not that it was correct (ARC-069). Not yet run on GitHub by Arcane.

`spell security ledger sync --comments <file>` copies the gate's ledger records from pull request comments into `docs/security/reviews/<year>/` and regenerates `docs/security/reviews/README.md`. It makes no network request: the caller fetches the comments of merged or closed pull requests and passes them as a JSON list of `{pr, author, body}`, for example with `gh api "repos/<owner>/<repo>/issues/<number>/comments?per_page=100" --jq '[.[] | {pr: <number>, author: .user.login, body}]'`. It accepts a comment only when its author is `github-actions[bot]` and its body is the gate's marker and one record in canonical form for that pull request. Each other comment is skipped and named by its position, with exit 1. When a review was recorded more than once for the same pull request and binding, the latest is kept. A record already in the ledger is never rewritten. The command checks what a comment says, not that GitHub served it, and any workflow in the repository posts under the same bot account, so the ledger is a log and never evidence (ARC-068). Commit its output alone: such a change needs no review.

`spell security setup verify [--facts <file>] [--ref <revision>]` reports each requirement of the hosted gate as `met`, `not met` or `cannot check from here`, with the next action, and prints the row of the support matrix that applies. From the committed files it checks the declaration, the threat model, the feed catalog, and that the gate and feed workflows equal what this CLI prints for the CLI version they name. It makes no network request. What only the provider knows (the event policy, the environment and its branch limit, the token's shape, the required check, the age of the last feed run, the repository's visibility and plan) comes from a facts file the caller fills in. A requirement nobody stated is `cannot check from here`, never `met`. The exit code is 0 when nothing it checked is missing, so a run with no facts file passes on the committed files alone and says how many requirements it could not check. A blocked `spell security readiness` in a project that declares the check with no feed configured names this command.

### The hosted gate is the recommended setup

For a repository on GitHub, the hosted gate (ARC-066, ARC-067) is the setup to use. The two unscheduled templates above stay for projects that run their own trusted runners. The difference is who can write what the check trusts: under the hosted gate no agent session can, because the review, its record and the check are all produced by a workflow that is read from the default branch.

What a project needs, in the order `spell-security-setup` gives it, one step per turn:

1. The declaration and the threat model in the manifest: `"security": { "readiness": "required", "threat_model": "<path>" }`.
2. A committed catalog of public package names, named as `security.feed_catalog`.
3. `.github/workflows/security-feed.yml`, as `spell security template github-feed --catalog <path>` prints it.
4. `.github/workflows/security-gate.yml`, as `spell security template github-pr-hosted` prints it.
5. An Actions policy that allows `pull_request_target` for the gate's workflow file only.
6. The environment `security-review`.
7. That environment limited to the default branch, before any secret is in it.
8. The model token, entered by the maintainer as that environment's secret.
9. One successful run of the feed workflow.
10. `Security review gate` as a required check, added last, after the gate has been seen to work.

Optional: the environment `security-approval`, with the maintainer as required reviewer, no secret and self-review allowed. A project that declares `security.ci_definition` needs it, because a change to a declared path waits there after its review (ARC-071).

`spell security setup verify` reports each of these as `met`, `not met` or `cannot check from here`. Arcane changes no setting and asks for no secret: steps 5 to 10 are the maintainer's.

| Repository | Plan | Can the gate be required? | Reviewing provider |
| --- | --- | --- | --- |
| Public | Any (observed on GitHub Free) | Yes, with an Actions policy, a ruleset and an environment | Claude on a subscription token (observed to run). Codex needs an API key, which is billed, and has not been run. Copilot as the reviewer is not built. Dependabot pull requests are refused until one is observed. |
| Private | Pro, Team, Enterprise | Yes (inferred from the plan pages, not observed) | The same. Findings need another sink unless code scanning is licensed. |
| Private | Free | No. The review can run and nothing can require it. | The same |

What the hosted gate does not do: it does not stop a repository administrator from changing the rules, it does not stop a session on the maintainer's own machine that uses their login, and it does not make the model's verdict correct. ARC-067 lists what was observed and what is only claimed. As of 2027-01-01 the gate is not installed in Arcane's own repository and the template has not run on GitHub as a whole.

Run these definitions only under trusted policy control on ephemeral isolated agents. Keep the trusted CLI and workflow definition outside contributor control. Never expose protected feeds or review stores to arbitrary PR code. Restrict evidence writes and keep review mounts read-only. Fork execution requires a separately isolated trusted setup.

The shared spell fragment covers authoring, synchronization, review updates, completion and raw CLI, MCP and REST fallbacks. It does not intercept independent provider commands. Provider enforcement requires installing and requiring the checks separately. No active workflow, schedule, provider policy, vote, merge or publication is created here.

Related: [[.arcane/spells/spell-security-review]] and [[.arcane/governance/cicd-standards]].
