# Project context: BMAD profile

**Read this before changing the profile's BMAD integration.** Harness evidence
is dated 2026-12-21; the profile package is now 4.6.0 (2026-12-23). This file
records package scope, repository boundaries, verification, and known limits.
The bmad-ui application is maintained separately.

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

## Clarified direction (2026-12-21): agent harness

The confirmed product objective is a true BMAD profile/harness: the BMAD
persona skills dispatched as OMP task agents through `task.agent`, with BMAD
main as dispatcher. **Design approved 2026-12-21:** seven namespaced `bmad-*`
wrappers (`bmad-analyst`, `bmad-pm`, `bmad-po`, `bmad-architect`, `bmad-dev`,
`bmad-ux-designer`, `bmad-qa`) under the profile `agent/agents/`, each
autoloading the canonical BMAD persona skill; BMAD main dispatches through
`task.agent`; OMP built-ins are preserved; missing persona skills must fail
visibly with an install hint; `bmad-tea` must be source-reproducible — the
requirement stands and is **not yet satisfied**.
**Implementation state:** partial evidence, not acceptance-complete. What is evidenced: the tracked file
`agent/extensions/bmad-manager/domain/module-source.ts` pins the TEA
source selector (`bmad-code-org/bmad-method-test-architecture-enterprise`) to
the exact tag `v4.10.3` and commit
`c54253c304c812c7e6ac8a313378a526b019c73d`, and manager staging consumes that
`pinnedRef`; QA's focused manager test for the pin passed. The local generated
`skills-lock.json` (which pins `bmad-tea` at the same commit,
`skillPath` `skills/bmad-tea/SKILL.md`, tracked hash) remains
gitignored/untracked working-tree state and is **not** the source of truth.
Whether a clean fresh install from the tracked pin produces the locked
TEA entries remains unverified. OMP discovery/selection/rules focused test execution is no longer blocked: QA's final focused suite passed 58/0 across
seven test files after switching to direct pinned OMP 19.8.6 source imports
and a deterministic `getAgentDir`/`setAgentDir` setup. These focused tests
and the install evidence below are partial implementation/test evidence
only: no wrapper implementation completion is claimed, the approved
all-seven acceptance scope and Bead .9 remain open, and TEA clean-source
reproducibility remains unverified. The earlier GitHub PR runtime guard was
supporting infrastructure, not completion of the harness objective; it was
removed in profile 4.6.0. Git lifecycle expectations are now natural-language
rules in `agent/RULES.md`, not technical PR-operation enforcement. The local
`omp-profile install --config-merge` status recorded below reflects the 4.5.0
package state at the time, not the current package version. The approved design,
its risks, and the resolved decisions are recorded in
[`docs/research/omp-bmad-agent-harness-design-20261221.md`](research/omp-bmad-agent-harness-design-20261221.md).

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
