# Contributing to Arcane

Thanks for your interest in improving Arcane! This project is built **with Arcane** and in the open — contributions of all sizes are welcome.

## Ways to contribute

- 🐛 **Report a bug** — open an issue with the Bug report template.
- 💡 **Request a feature or a new spell** — open an issue with the Feature request template.
- 📖 **Improve docs** — typos, clarifications, and examples are great first PRs.
- 🔧 **Send a PR** — fixes, new spells, governance templates, or adapters.

## Development setup

```bash
git clone https://github.com/codemagicianhq/arcane.git
cd arcane
npm ci          # install dependencies (Node.js 18+ required; 20+ recommended)
npm test        # run the suite
npm run build   # produces dist/index.js + dist/assets/
```

Useful scripts:

| Script                           | What it does                                               |
| -------------------------------- | ---------------------------------------------------------- |
| `npm test`                       | Run the Vitest suite                                       |
| `npm run test:coverage`          | Tests with coverage                                        |
| `npm run lint`                   | ESLint                                                     |
| `npm run typecheck`              | `tsc --noEmit`                                             |
| `npm run typecheck:all`          | `tsc -p tsconfig.all.json`: adds `scripts/` and `test/`    |
| `npm run build`                  | Bundle the CLI and copy assets                             |
| `npm run check:self-host-parity` | Fail when generated dogfood copies have real content drift |
| `npm run fix:self-host-parity`   | Regenerate dogfood copies from canonical assets            |
| `npm run check:demos`            | Fail when the README demos differ from the built CLI       |
| `npm run fix:demos`              | Build, then regenerate the README demos in `assets/demo/`  |

> Asset source lives in `src/assets/` and is copied to `dist/assets/` at build time. Edit the **source** in `src/assets/`, never `dist/`.

### README demos

The animated demos in `assets/demo/*.svg` are captured from the built CLI by `scripts/demos.ts` (ARC-058); the scenarios live in `scripts/lib/demos/scenarios.ts`. Never hand-edit an SVG. `npm version` regenerates them as part of the bump, and CI's `check:demos` fails when a change alters what `spell init` or `spell agents` prints without them: run `npm run fix:demos` and commit the result. Generating them needs Node 18.18+ or 19+ (`node --import`).

### Generated self-host copies

Files registered by `src/modules/registry.ts` under root `.github/`, `.arcane/`, and `.claude/` are **generated dogfood output**. Their canonical sources live under `src/assets/`.

- Never hand-edit a generated root copy. Edit its `src/assets/` source, then run `npm run fix:self-host-parity`.
- `fix:self-host-parity` is the only supported writer for these root copies.
- CI runs `check:self-host-parity` and fails on missing or substantive content drift.
- Line-ending-only differences are normalized during comparison and do not fail the gate.

### Writing tests

`test/helpers/` provides shared building blocks — use them instead of hand-rolling the same fix twice; `npm run lint` enforces the first two:

- **Fixture cleanup:** `createFixtureDir`/`removeFixtureDir` (`test/helpers/fixture-dir.ts`, re-exported from `test/helpers/git-fixture.ts`). `removeFixtureDir` retries through the transient `EBUSY`/`ENOTEMPTY` window a virus scanner or search indexer can hold a just-closed handle open for — a direct `rm`/`rmSync`/`fs.rm`/`fs.rmSync` call anywhere under `test/` outside `test/helpers/` itself is a lint error.
- **Named test timeouts:** `HEAVY_TEST_TIMEOUT` / `VERY_HEAVY_TEST_TIMEOUT` / `NETWORK_TEST_TIMEOUT` (`test/helpers/timeouts.ts`) for tests with real subprocess, filesystem, or network cost that trips vitest's default 5000ms under full-suite contention. A numeric literal as `it`/`test`'s third argument is a lint error — add a new named constant with its own reason if none of the three fit, never a bare number. Never raise vitest's global `testTimeout`; that masks a genuine hang anywhere else in the suite.
- **Prose assertions:** `normalizeProse`/`expectProseToContain`/`lineContaining`/`blockContaining`/`expectNotNegated` (`test/helpers/prose.ts`) for asserting against hard-wrapped markdown (governance docs, prompts) without breaking every time the source re-wraps a sentence.

## Pull request guidelines

1. **Branch** off `main` (`type/short-description`, e.g. `feat/spell-foo`).
2. **Conventional Commits** for messages: `type(scope): description` (e.g. `feat(cli): add spell foo`).
3. **Keep PRs focused** — one logical change per PR.
4. **Tests + lint must pass** — CI runs `lint`, `typecheck`, `test`, and `build` on every PR.
5. **Update docs** when you change behavior (README, governance templates, or the relevant spell).
6. Fill out the PR template so reviewers have context.

## Approving a CLI release

Merging to main runs CI and a read-only release status check when the version or changelog changes. Neither a merge nor publishing a GitHub Release starts an npm upload.

1. Review the current main commit, its passing CI checks, the package version and the changelog. The heading for a new release must use the intended publication date in UTC. If the date changed, correct it through a PR first.
2. When authorized to publish, open **Actions → Publish → Run workflow**, select **main**, and enter the exact version without a leading v and the full 40-character SHA of that reviewed commit. Running this workflow is the approval for **both** GitHub and npm. There is no additional prompt. This is a separate maintainer action, not a two-person review requirement.
3. Verify the release tag, npm version, downloadable archive and provenance. If main moves before the release check, review the new revision and submit a fresh approval. Reruns cannot reuse the original approval.

If publication stops after creating a GitHub Release, first check whether npm already accepted the version. Allow time for registry propagation. For an unpublished version, a new dispatch can resume only when the existing stable release tag still matches the approved main commit. Stop on a conflicting tag or changed main and investigate before proceeding. Never move a published tag or retry an accepted version. Use the updated workflow on main, never an older tag or a historical run.

### Reviewing a dependency refresh

Use npm registry installs such as `npm install --global arcane-cli@X.Y.Z`. npm uses the registry's `_hasShrinkwrap` flag to discover the packaged lock. A direct archive, a registry mirror missing the flag or another package manager can resolve different versions. Installing from Git or running `npm pack` in the checkout also skips release staging.

1. For a dependency fix, update the affected package and the development lock in a clean checkout without an existing `node_modules`. Review the changed versions, registry URLs, SHA-512 values and optional native variants for all supported platforms. Keep security updates in a focused PR and request a patch release promptly. Existing releases keep their original pins.
2. With Node 24 and npm 11.16.0, run `npm ci`, `npm run build` and `npm run check:release`. The last step creates a temporary runtime-only `npm-shrinkwrap.json` from the reviewed lock. Never commit a second root lock. The test uses a loopback registry with and without the flag, verifies a fresh project install, compares a temporary global installation byte for byte (excluding generated shims and npm metadata), loads the native keyring binding and reports drift from a separate archive install. It needs access to the public npm registry.
3. Check all three install jobs on main before dispatching Publish. The workflow requires their success on the approved SHA, builds and checks an archive on Linux, then publishes those same bytes with provenance. After npm accepts it, the workflow checks a public installation, archive integrity, registry signatures and verified provenance. On a failure, pause distribution and investigate the registry metadata and affected versions. Ship a new reviewed patch for a defective release.

### GitHub runner compatibility

Node 24 actions require Actions Runner 2.327.1 or newer. Authenticated Git operations inside Docker actions require 2.329.0 or newer. [Checkout v7](https://github.com/actions/checkout/blob/3d3c42e5aac5ba805825da76410c181273ba90b1/README.md) blocks fork head checkouts in privileged pull request workflows by default. The generated hosted security review keeps that guard. A blocked checkout leaves the review incomplete. Keep the gate closed and use an independently trusted review path for forks. Regenerate and review existing workflow files before adopting the new pins.

## Authoring spells

New or changed spells follow the **Spell Authoring Standards** rubric (`spell-authoring-standards.md`). In short: a clear invocation contract, no org-specific coupling, a complete workflow, and an explicit output/acceptance spec. Run the org-token lint before submitting.

## License of contributions

By submitting a contribution, you agree that your work is licensed under the project's **MIT License** (inbound = outbound). You retain copyright to your contributions.

## Code of conduct

Participation is governed by our [Code of Conduct](./CODE_OF_CONDUCT.md). Be kind.
