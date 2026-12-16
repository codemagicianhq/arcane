---
name: Spell — Summon Venture
description: Choose a home and display for a new venture, then create its private hub records or route to a standalone workspace.
tagline: Stand up a new venture from zero
claude_description: Use PROACTIVELY when creating a new venture and choosing a hub or standalone workspace.
argument-hint: Venture Name | Venture Type | One-line description | Optional home and display
agent: agent
---

## Executive Summary

- This prompt creates a new venture in a **hub** repo: the venture folder, its starter docs, its two idea/todo books, and its registry entry — one operation instead of several manual steps.
- **Hub-gated writes** require `role: "hub"` in the selected checkout. Standalone placement uses its own private store.
- Use this when starting a new venture (business, product, or personal project) that the hub should track.
- Input format is: `Venture Name | Venture Type | Description` — prompt will ask for missing fields.
- Renamed from `spell-bootstrap-business` — venture books and the registry didn't exist when that spell was named. Clean rename, no compatibility alias, per ARC-008's precedent (cited as plain text, not linked — this file ships; see `agent-output.instructions.md` → Doc-ID Link Format).

---

## Step 0 — Choose the home and display

Before creating any files, resolve the intended destination. Check a local `playbooks/venture-placement.md` when present. If the operator has not already decided, ask one grouped question with the available hubs and display options. Offer the current hub, another named hub, a standalone workspace without a hub, or deferring placement. Keep a registry-only choice available when no display is wanted. Confirm the audience before exposing a private name. Do not ask again for choices already supplied.

- **Existing venture** or a request to add, move or hide one — use [Place Venture](spell-place-venture.md) and stop this creation workflow.
- **Standalone** — use [Place Venture](spell-place-venture.md) for the selected local workspace, collecting the missing details in Step 1 first. Skip hub scaffolding, hub writes and Steps 2–4. If standalone registration is unavailable, report that and leave the project unchanged.
- **Hub** — operate in the selected hub checkout, including when choosing a different hub from the current one. Defer display by creating only the private registration in a confirmed hub. If the home itself is undecided, show a plan and make no writes.

## Hub gate for Steps 1–4

Read the selected checkout's `.arcane.json`. Hub creation requires `role: "hub"`. If missing or invalid, stop before writing. Ask for the intended hub or route to the standalone procedure. Never infer hub status from a `ventures/` directory. Never reconfigure a consumer.

In the selected hub, resolve `{BUSINESS_ROOT}` from `.arcane.json`'s `business_root` field (default `ventures/`). Check that the resolved root, registry and new folder stay inside the checkout. Read any existing registry before writing. Reject malformed records, path traversal and slug or alias collisions. Route an existing venture to [Place Venture](spell-place-venture.md) without overwriting its books.

## Step 1 — Gather Venture Details

Parse the prompt argument as:
`<Venture Name> | <Venture Type> | <One-line Description>`

If any required value is missing, ask only for missing fields. Additionally ask for **ownership** if not stated or inferable from context: `llc` (company-owned), `co-venture` (shared with an external partner), or `personal` (non-commercial, no co-owner) — never guess this; it's load-bearing for the registry and for later idea-lifecycle disclosure decisions.

Use these files first (each is optional — if missing, proceed as noted):

- [playbooks/new-business-setup.md](../../playbooks/new-business-setup.md) — setup playbook. If `playbooks/` doesn't exist, skip and derive steps from the venture-type checklist below.
- [naming-conventions.md](../../.arcane/governance/naming-conventions.md) — slug/file naming rules. If missing, default to lowercase-with-dashes slugs.
- `{BUSINESS_ROOT}/_template/overview.md` — overview template. If missing, generate a minimal overview from the fields below.
- [.arcane/templates/venture-template/IDEAS.md](../../.arcane/templates/venture-template/IDEAS.md) and [.arcane/templates/venture-template/TODO.md](../../.arcane/templates/venture-template/TODO.md) — book stubs. If missing, use the header format from [[spell-save-idea|spell-save-idea]] / [[spell-todo|spell-todo]].
- [README.md](../../README.md) — repo navigation. If missing, skip cross-linking.
- [project.md](../../project.md) — project context. If missing, skip.

## Step 2 — Create the Venture

1. Create `{BUSINESS_ROOT}/<slug>/` using existing repo style (lowercase with dashes). If `{BUSINESS_ROOT}` doesn't exist yet, create it.
2. Create these files:
   - `overview.md` from template, filled with provided venture details and current date.
   - `config.md` with placeholders for `{PLATFORM_NAME}` configuration, data paths, and platform integrations. (`{PLATFORM_NAME}` is the org's operating platform — resolve from `.arcane.json`/frontmatter; ask if unset.)
   - `legal.md` with baseline legal checklist and links to relevant repo docs.
   - `IDEAS.md` from the venture-template stub, with the venture name filled in.
   - `TODO.md` from the venture-template stub, with the venture name filled in.
3. Add a startup checklist tailored to the venture type (`e-commerce`, `app`, `protocol`, `service`, or `personal`).

## Step 3 — Register the Venture

Open (or create, with the standard header — see `{BUSINESS_ROOT}/registry.json`'s own `_comment` field for the expected shape) `{BUSINESS_ROOT}/registry.json` and append an entry keyed by the slug:

```json
"<slug>": {
  "name": "<Venture Name>",
  "aliases": [],
  "status": "idea",
  "visibility": "private",
  "ownership": "<llc|co-venture|personal>",
  "tracking": "none",
  "repos": []
}
```

`status` starts `"idea"` and `tracking` starts `"none"` — this spell only creates the hub-side folder, it does not provision a code repo or tracker project. Update the `repos[]` array separately once a real repo exists. `visibility` defaults to `"private"`; only change it if the operator states the venture is public-facing at creation time.

After saving, parse the registry and verify the new entry, the five files and preservation of all prior records. For requested display changes, follow [Place Venture](spell-place-venture.md) with the choices already supplied. Keep the default idea status independent of placement. If no display integration is available, report a registration with pending display.

## Step 4 — Cross-Links and Summary

Add cross-links only when appropriate:

- Update [README.md](../../README.md) only if there is a clear place for venture navigation.
- Update [TODO.md](../../TODO.md) (hub root) only with concrete, actionable next tasks — venture-specific tasks belong in the new venture's own `TODO.md`, not here.

Return a ready-to-start summary.

Output format:

## Created

- File and folder paths created, including the `{BUSINESS_ROOT}/registry.json` entry.

## Defaults Applied

- Slug, ownership, naming decisions, and template assumptions used.

## Immediate Next Actions

1. Action one.
2. Action two.
3. Action three.
4. Action four.
5. Action five.

## Questions To Finalize

- Up to 3 targeted questions, or `None`.

Rules:

- Follow repository frontmatter conventions.
- Do not create Azure resources directly; document steps only.
- Keep generated docs editable and operational, not verbose.
- Hub scaffolding runs only inside the selected, verified hub. Report the chosen home and display, access, verification and any pending placement separately.
