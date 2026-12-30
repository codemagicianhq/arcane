# Recover an interrupted weekly security check

An interruption leaves a warning. A trusted weekly scan on another machine can cover the same request. The original machine verifies that result on its next explicit daily or weekly check, saves the findings, then removes only the covered warnings. Opening a session reads the local cache. Only an explicitly started standby polls for stalled work.

A successful scan can still find problems. A pending warning or a finding keeps the command exit nonzero. Recovery never fixes code, approves a PR or sends a message.

## One-time setup

Use one protected coordinator per repository and branch and the same trusted CLI build on every machine. Coordinated mode requires Node 24 or newer on POSIX with local SQLite locking. Use a separate private local store for each checkout. Never mount a shared database or reuse a store with earlier clients. Serialize inventory refreshes and checks for each checkout.

1. Provision an Ed25519 key pair in a protected environment. Keep the PKCS#8 PEM private key on the trusted weekly producer. Pin the SPKI PEM public key independently on all participants. Generate two different random 32-byte tokens encoded as 64 lowercase hexadecimal characters. The reader can see private reports. The writer can reserve work and record pending observations. Limit both roles to authorized machines.
2. Give each role its own JSON file outside the checkout. Set `ARCANE_SECURITY_RECOVERY` to its absolute path. Use files owned by the service account with mode 0600 in private directories with mode 0700. Protect ancestors, backups, logs, ACLs and same-user access. Never commit these files or expose them to checkout code, PRs or forks.
3. Include `repository` (a stable project identifier), `branch` (e.g. `main`), `publicKey` and `reader` on every role. Use JSON strings for PEM values with escaped newlines. Add the following properties.

| Role | Additional JSON properties |
| --- | --- |
| Coordinator | `writer`, `database` (canonical absolute path on persistent local storage), `port` (integer, 0 selects an available port) |
| Daily reader | `url` (the private coordinator endpoint) |
| Weekly producer | `url`, `writer`, `privateKey` |

4. Start `spell security coordinator` from a trusted directory outside the config and data trees. It prints a loopback URL. For remote clients use a trusted HTTPS endpoint forwarding POST requests to the loopback root over a protected network. Restrict access, rate-limit requests and disable caching, body logging, token logging and redirects. Keep one authoritative history. Never restore an older database under the same active trust configuration.
5. From the checkout root use the [runner inputs](PLAN.md#runner-inputs-and-evidence), including a separately approved `ARCANE_SECURITY_FEED_SHA256`. Apply the same private feed, MCP policy and review settings to both modes. Keep source and inputs stable during the check. Use a trusted installed CLI outside the tree. Each weekly scan temporarily copies source into private scratch storage. A later weekly capture cleans abandoned copies in that store. Protect and dispose of ephemeral disks accordingly.

## Automatic takeover

Ordinary checks run once. For an optional backup, add this field to the protected **coordinator** JSON and restart the coordinator. An empty object uses the same defaults. Omitting the field disables takeover.

```json
{ "takeover": { "heartbeatSeconds": 30, "silenceSeconds": 300, "maxReplacements": 2 } }
```

On the backup computer, prepare a separate matching checkout and private store. Use the same verified scanner version and approved inputs. The backup needs the full trusted weekly producer role, including signing authority. Never give it to untrusted code. Start `spell security standby` from that checkout **before** the first machine runs `spell security check weekly`. Leave the standby running in the foreground. Stop it with Ctrl+C. No service or recurring job is installed.

The scanner checks in every 30 seconds. After five minutes without a check-in, the next poll can trigger a fresh scan from the beginning. The coordinator grants one matching backup the reservation in a single transaction. A check-in arriving first cancels that opportunity. A late scan cannot overwrite the winner. Daily checks on the original computer reconcile the signed result as described below. Findings can keep a warning visible after recovery.

- Choose whole seconds with at least one second between check-ins and at least three check-in intervals of silence, up to 86,400 seconds. Allow for load, clock changes and network delays. A process that can still check in may need manual intervention.
- The coordinator counts accepted replacements against each open matching request, including replacements that crash or lose their reply. The limit is 1 to 10. The count survives a restart. At the limit, inspect the warning, correct the problem and run a trusted weekly check explicitly. A successful result closes only the requests it covers.
- Only the current monitored reservation is eligible. A check interrupted before reservation, an older client or a superseded request with different inputs needs manual review. The backup will not adopt different inputs. Keep evidence and restore the matching checkout where possible.
- A standby is a long-running worker. Its output describes activity and the latest scan. Monitor its liveness separately. Three consecutive poll failures or three unsuccessful claim requests stop the worker. Restore connectivity and restart it. A missing coordinator prevents takeover. Keep its database and clock reliable. To disable takeover, stop standbys and remove the coordinator field before restarting it.

## Computers and hosted jobs

Run `spell security check weekly` with the producer file. Run `spell security check daily` with the reader file. The GitHub and Azure templates supply the trusted branch reference and revision. For detached checkouts supply `ARCANE_SECURITY_CI_REF` (e.g. `refs/heads/main`) and `ARCANE_SECURITY_CI_REVISION` (full commit ID) from protected provider metadata. A branch name supplied by checkout content is insufficient. Use a protected branch, trusted job definition and clean isolated runner. Provision inputs outside the checkout before the job starts. Never run project scripts with these credentials. Keep private evidence off public build artifacts.

This repository’s hosted CI exercises automatic takeover with disposable processes, synthetic data and temporary credentials on one runner. That test has no connection to a private coordinator.

The templates still select dedicated pools by default. A hosted job needs an approved runner image, protected configuration, secure connectivity and a persistent coordinator. Use separate identities for daily and weekly jobs. Monitor every job's start, finish, exit code and last successful coverage externally. An absent job cannot report its own failure. The CLI suppresses repeated changes within a local store. Queue delivery failures independently until acknowledged and deduplicate across disposable runners in the delivery service.

## What clears automatically

The coordinator serializes reservations. A new weekly reservation supersedes earlier producers. Only a complete signed scan may cover the exact request IDs reserved before capture. Repository, branch, commit, file manifest, CLI version, approved feeds, policies and reviewed exceptions must match. A late request waits for a subsequent scan. Open requests for other inputs remain visible across machines. Counts from incomplete observations can include more than one version of an issue.

A daily check can display a verified weekly source result for less than seven days across advisory feed refreshes when no request is pending. It still audits today's feed. Historical coverage cannot clear a pending request. Local startup can only show the last known result. Run an explicit check for current shared state.

## If a warning remains

- **Busy or interrupted** — Wait for the other local job to finish. Retry with the original inputs while the approved feed is fresh. Leave the SQLite lock file in place. A new producer can supersede a dead process. Rerun the original machine's daily check after publication.
- **Service or storage unavailable** — Restore access and retry. An attempt interrupted before registration may be visible only in its original home. Run a protected weekly retry there to register any matching local requests. Preserve the original cache and evidence. Never treat a missing marker as proof of a successful run.
- **Changed, expired, unbound or unsupported inputs** — Preserve old evidence. Never backdate inputs or infer a missing binding. Inspect all affected machines, resolve outstanding observations and document which files could not be checked. Links, unsupported assets and files over 5 MB can block coverage. Use independent review for those gaps. A changed checkout or refreshed feed may require manual review even after successful publication.
- **Manual retirement or lost authority** — Stop all writers and readers. Archive the coordinator database and all affected local stores, caches and markers privately. Reconcile every unresolved request against the original evidence and record an operator decision for each. For a fresh start use a new coordinator database, keys and tokens, clean homes and fresh stores. Run a complete weekly scan and verify it from a second reader before retiring the old setup. A fresh start never establishes coverage for an old request. If evidence is missing, keep the gap open.

Only trusted runner processes and protected storage are in scope. Signatures verify the producer's statement. They cannot establish the integrity of a compromised producer, a rolled-back coordinator, concurrent hostile filesystem edits or the actual provider setup. Local cache updates use atomic replacement. Process interruption tests do not establish durability through power loss.

See also [[docs/plans/security-coverage/PLAN]].
