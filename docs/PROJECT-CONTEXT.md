# Project context: BMAD profile

**Read this before changing the profile's BMAD integration.** Status: 2026-12-06.
This file records package scope, repository boundaries, verification, and known
limits. The bmad-ui application is maintained separately.

## Current intent

This package manages BMAD runtime modules in the active OMP profile through
`/omp:bmad`. It does not manage scaffolds or bmad-ui, bundle upstream skills,
or create per-project `_bmad/` state. Module selectors may be BMAD module codes
or source paths accepted by the official `bmad-method` installer; do not add a
skill-name allowlist.

The extension has one entrypoint at
[`agent/extensions/bmad-manager/index.ts`](../agent/extensions/bmad-manager/index.ts).
Command adaptation, lifecycle coordination, module identity, and upstream
adapters live under that same extension directory. Preserve that boundary;
share code within the extension rather than adding a second profile extension.

## Repository boundaries

| Repository | Root/package | Responsibility |
|---|---|---|
| Profile | This directory; package version is in `config.yml` | OMP overlay and profile-scoped BMAD runtime-module lifecycle. |
| bmad-ui | Separate Git checkout at `_bmad-ui/`; app package at `_bmad-ui/_bmad-ui/` | Dashboard and app runtime, including OMP RPC integration. Not managed by this profile. |

Keep these as separate Git roots. `_bmad-ui/` is excluded by the profile
`.gitignore`. Identify the active repository before any Git operation. Beads
work does not authorize commits.

## BMAD runtime-module lifecycle

Sources:
[`agent/extensions/bmad-manager/`](../agent/extensions/bmad-manager/).
Focused tests include `tests/bmad-skill-manager.test.ts`,
`tests/release-tags.test.ts`, `tests/bmad-profile-extension.test.ts`, and
`tests/official-bmad-installer.test.ts`. Run them from this repository root:

```sh
bun test tests/release-tags.test.ts tests/bmad-skill-manager.test.ts \
  tests/bmad-profile-extension.test.ts tests/official-bmad-installer.test.ts
```

- Installing the profile registers `/omp:bmad`; it does not install modules or
  create project `_bmad/` state.
- `/omp:bmad` status/tags are read-only. Install/update/remove are explicit.
- Module selection is dynamic. Pass selected sources to the upstream installer;
  validate its output and lock metadata before promoting discovered skills to
  the active profile's `skills/` directory. Do not map legacy repositories onto
  other modules or add a maintained skill-name allowlist.
- The installer runs in a temporary directory with Pi as its target. Its
  `.agents/skills` output is staging data only. Core Tools may be included as
  an upstream dependency.
- The profile manifest tracks skill hashes and per-module ownership. Removal
  preserves modified, unmanaged, or still-shared skills.
- Stable GitHub tags are resolved when the command runs. No background
  monitoring or automatic updates.
- Restart OMP after runtime skill changes. BMAD project setup and
  `_bmad-output/` artifacts remain per-project.

## Separate bmad-ui checkout and OMP RPC patch

The bmad-ui application remains under the separate `_bmad-ui/` Git root. Do
not add its launcher, installer, or scaffold manager back into this profile
without a new, explicit scope decision.

The app's request path is:
`vite.config.ts` → `scripts/agent-server.ts` →
`scripts/server/routes/index.ts` → `routes/workflow.ts` →
`runtime/sessions.ts` → `runtime/omp-rpc.ts` →
`omp --mode rpc --no-ui`.
`POST /api/workflow/run-skill` validates the requested skill, maps legacy UI
skill IDs to skills available in the active profile, writes the prompt/session
log, and starts an OMP session. Unknown skills return HTTP 400. UI-compatible
`/api/orchestrator/*` names remain, but do not launch a separate
`bmad-orchestrator` process.

The app requires Node.js 24+ and pnpm 10+. Its checks are documented in the
app's own README and `docs/development-guide-bmad-orchestrator.md` (historical
filename). Profile changes must not edit or commit that checkout.

## Package and issue workflow

Profile payload or metadata changes require a package SemVer bump in root
`config.yml` and a dated entry in `CHANGELOG.md`. Validate with
`omp-profile list --source .` and a dry-run install using a temporary target;
never run a real profile install during validation unless separately
requested.

Use the tracker configured by this repository for read-only issue inspection.
Tracker state does not grant Git authorization. Do not stage, commit, push, or
mutate tracker state unless the user separately authorizes that specific
action.
