# Project context: BMAD profile and bmad-ui

**Read this before a new session about the BMAD skill procedure or bmad-ui integration.** Status: 2026-12-05. This briefing records current user decisions and links to their implementation; it is not a reconstruction of every original decision.

## Current user intent

Keep this profile focused on BMAD and bmad-ui lifecycle management. `/omp:bmad` and `/omp:bmad-ui` status/tags commands are read-only. Explicit install/update commands resolve the newest stable SemVer GitHub tag at invocation; no tag argument, background update, or compatibility-policy engine. Remove affects only unchanged profile-managed content.

For bmad-ui, the profile also starts, stops, and restarts the server. It prefers the profile-managed checkout and retains the project-local checkout fallback. The user is developing bmad-ui behavior separately; the profile does not own that app behavior or analyze BMAD/UI compatibility.

This lifecycle follow-up is Bead `bmad-78x` in this profile repository. Keep the profile repository and the user's bmad-ui fork as distinct Git roots. The fork is `digi4care/bmad-ui`.

## Repository boundaries and history

| Repository | Root/package | Responsibility |
|---|---|---|
| Profile | This directory; source package version 3.0.1 | OMP profile manifest, latest-stable-tag BMAD skill manager, and profile-scoped bmad-ui lifecycle manager/launcher. |
| bmad-ui | Separate Git checkout at `_bmad-ui/`; app package at `_bmad-ui/_bmad-ui/` | Dashboard and app runtime, including OMP RPC integration. The profile reads tags from `digi4care/bmad-ui`; it does not edit or commit this checkout. |

Earlier local snapshots are documented in [`implementation-trace.md`](implementation-trace.md): profile snapshot `97cfe366b57da271c1990d12f47315c326c43e03`, trace docs `c8483e141fd12541f3e0037c26036d2382204547`, and bmad-ui OMP RPC snapshot `69ed5437cf70adb4bc3606b749f2c5bc55b76d73`. These hashes are historical, not assertions about current branch heads. The profile `.gitignore` excludes `_bmad-ui/`; keep commits in the correct Git root. Previous Beads history for the earlier traceability work is retrospective and is described in the implementation trace.

## BMAD skill lifecycle

Source: [`agent/bmad-skills.ts`](../agent/bmad-skills.ts), registered by [`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts); GitHub tag discovery: [`agent/release-tags.ts`](../agent/release-tags.ts). Tests: `tests/bmad-skill-manager.test.ts`, `tests/bmad-profile-extension.test.ts`, and `tests/release-tags.test.ts`.

1. Installing the profile package registers the extension; it does not download BMAD skills.
2. `/omp:bmad` (or `/omp:bmad tags`) performs read-only GitHub Tags API discovery and reports the installed tag/commit, available stable BMAD-METHOD tags, and latest stable tag.
3. `/omp:bmad install` installs the newest stable tag only when BMAD is absent. `/omp:bmad update` updates to the newest stable tag available at invocation. No tag argument is needed.
4. Install/update copy the allowlisted 26 skill directories plus license into the active profile and record tag, commit, and entry hashes in `.bmad-skills-manifest.json`. Installation is staged and rolls back on failure. Unmanaged collisions and modified managed entries are not overwritten.
5. `/omp:bmad remove` removes only unchanged manifest-owned entries; modified entries are preserved and remain recorded. It does not remove other skills.
6. Tag discovery never installs or updates anything automatically. BMAD project `_bmad/` setup and artifacts under `_bmad-output/` remain separate. Restart OMP after a BMAD skill install/update.

## bmad-ui lifecycle and OMP RPC patch

Profile-side launcher and command registration: [`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts). Lifecycle manager: [`agent/bmad-ui-manager.ts`](../agent/bmad-ui-manager.ts).

- `/omp:bmad-ui` starts the profile-managed application if installed; otherwise it retains project-local checkout search. `restart`, `stop`, and `/omp:bmad-ui-stop` control the server. `tags`, `install`, `update`, and `remove` manage only the profile-owned checkout in the active profile's agent folder.
- Install/update resolve the newest stable SemVer tag from `digi4care/bmad-ui` at invocation. Status/tags display the installed tag and current stable tags. No background polling.
- The profile does not filter release tags by `OMP-Compatible` notes, store a compatibility range, or decide whether a BMAD/UI pairing works. Compatibility/runtime behavior belongs to the bmad-ui project.
- Install/update clone the resolved tag, verify its commit and repository origin, and install the nested app's locked dependencies with pnpm 10.19.0. Update/remove refuse modified or otherwise user-owned checkout content; generated `_bmad-ui/node_modules/` is excluded from that cleanliness check.
- UI project state remains in `<project>/.omp/bmad-ui`; removing the profile-managed checkout does not remove project state or project-local checkouts.

The bmad-ui request path remains: `vite.config.ts` → `scripts/agent-server.ts` → `scripts/server/routes/index.ts` → `routes/workflow.ts` → `runtime/sessions.ts` → `runtime/omp-rpc.ts` → `omp --mode rpc --no-ui`. `POST /api/workflow/run-skill` validates the requested skill, maps legacy UI skill IDs to skills available in the active profile, writes the prompt/session log, and starts an OMP session. Unknown skills return HTTP 400. UI-compatible `/api/orchestrator/*` names remain, but do not launch a separate `bmad-orchestrator` process.

The app requires Node.js 24+ and pnpm 10+. Its focused type/runtime checks are documented in the app README and `docs/development-guide-bmad-orchestrator.md` (historical filename). The profile lifecycle work does not change app behavior.

## Evidence and known gaps

- Live tags observed during this work: BMAD `v7.2.0`; bmad-ui `v0.2.1`. These values can change.
- Focused lifecycle tests: 18 passed, 58 expectations across release-tag, BMAD skill, extension, and bmad-ui manager tests; includes numeric repository-ID pagination.
- Package validation: `omp-profile list --source .` reported version 3.0.1; `omp-profile install --profile bmad --source . --dry-run --agent-dir <temporary>` preview passed.
- Full BMAD profile lifecycle E2E ran in a disposable HOME/profile: status, latest install, duplicate-install refusal, idempotent update, remove, previous stable install, update `v7.1.0` → `v7.2.0`, and final remove passed. The live API returned 173 tags across two API paths. Temporary state was removed; the installed profile was untouched.
- Prior bmad-ui app checks (2026-12-04): type check passed; six focused workflow/RPC tests passed. These checks predate the current profile lifecycle changes.
- A prior browser/model smoke returned output and wrote an artifact in a disposable project, but BMAD project bootstrap did not complete. There is no verified end-to-end run against a configured `_bmad/` project.
- The route scanner did not recognize the dynamically attached API routes, so its endpoint sign-in check was not run. This is not a security review. The launcher binds to loopback; do not expose the dev server to a network.

## Beads and Git record

The active lifecycle implementation task is Bead `bmad-78x` in this profile repository. The earlier profile release-manager planning bead `bmad-l4a` predates the latest-stable-tag decision. Beads track work; they do not authorize a Git commit. Keep Beads in this profile repo and do not mix it with the bmad-ui checkout's Git history.

The source package is version 3.0.1. The previously confirmed installed profile was version 1.0.0; this source change did not install or update it.

## Start here in a future session

1. Read this file, then [`implementation-trace.md`](implementation-trace.md) for source flow, state locations, current verification, and chronology; read [`_bmad-ui/docs/index.md`](../_bmad-ui/docs/index.md) for app documentation.
2. Use linked source and tests for behavior; do not infer original chronology from snapshot commits.
3. Before changing either repo, identify the relevant Beads issue and Git root. Keep the two repositories separate and record verification in the task.
4. Let the user's current question set scope; discussion of the BMAD procedure or bmad-ui patch does not imply approval for additional changes.
