# Private npm advisory coverage

Daily and weekly checks and PR readiness can consult a second, offline record set. Public collection and promotion never read or upload this file. Keep both the private data and approval settings outside the checkout. Do not include private names in the public catalog.

1. A package owner checks internal reports for the exact release and records dates, sources, artifact identity and affected advisories. Save the supporting document as `<sha256>.evidence` beside the private JSON file. Hash the exact document bytes with SHA-256. Keep this directory restricted to the runner and trusted reviewers.
2. A different reviewer verifies the evidence, identities and advisory ranges. They approve the exact JSON bytes through the protected runner configuration. Never derive the trusted pin automatically from the input being audited. The CLI validates hashes and distinct identity strings. It cannot authenticate people or judge the truth of a document.
3. Set `ARCANE_SECURITY_PRIVATE_FEED` to the absolute private JSON path and `ARCANE_SECURITY_PRIVATE_FEED_SHA256` to its approved lowercase SHA-256. Keep the usual public feed, digest and store settings. Omit both private settings for public-only runs.
4. Run `spell security check daily` and `spell security check weekly`. Supply the same protected settings for `spell security readiness`. Review the protected reports. A different private digest changes the PR review binding. No global installation or scheduling changes are required for local tests.

## Format

Use a JSON object with numeric `schema` 1 and a nonempty `records` array. Each record requires these fields.

| Fields | Meaning |
| --- | --- |
| name, version, resolved, integrity | Exact npm lock identity, HTTPS tarball URL without credentials, query or fragment, and SHA-512 integrity. Use one record per artifact. Names must be absent from the public feed. |
| owner, reviewer, source | Distinct accountable identities and a reference to the internal advisory source. |
| evidence_sha256 | Lowercase SHA-256 of the supporting file. |
| checked_at, reviewed_at | UTC timestamps with milliseconds, for example 2026-01-01T12:00:00.000Z. Review must follow or coincide with the check. Both must be under 24 hours old. |
| complete, verdict | Boolean true and the string approved. Pending decisions cannot establish coverage. |
| advisories | Array of applicable records with id, severity (low, moderate, high or critical), matching semver range and fixed version or null. An empty array requires an explicit no-known-advisories determination. |

Only explicit HTTPS downloads from registry.npmjs.org can use public name and version coverage. Other explicit sources require exact private evidence. Legacy locks without a resolved source still use name and version matching, so their origin is unverified.

The oldest check or public timestamp limits freshness. A broken evidence chain invalidates the configured snapshot. A missing artifact leaves the affected lock incomplete. Private advisories follow the normal severity gates. Private evidence never supplies unlocked tool estimates or upgrade recommendations. Renew evidence when the artifact changes, a new report arrives or the check expires. Examples with disposable packages are in the security check and readiness tests.
