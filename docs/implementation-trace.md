# BMAD profile and bmad-ui implementation trace

This document is the versioned entry point for understanding the integration. It describes the checked-in code, its boundaries, the checks run, and the work that remains unverified. It is not a claim that the original implementation had an incremental audit trail.

## Repository boundaries

| Part | Location | Git boundary | Responsibility |
|---|---|---|---|
| OMP profile package | This repository root | Profile repository; initial snapshot commit `97cfe366b57da271c1990d12f47315c326c43e03` | Registers the release managers, installs selected BMAD skill tags on request, and manages compatible bmad-ui releases in the active profile. |
| bmad-ui checkout | `_bmad-ui/` | Separate checkout, pinned base `be7fdf8c1771e376b15e366430aee9ae3cf0d40f`; local integration commit `69ed5437cf70adb4bc3606b749f2c5bc55b76d73` | Serves the dashboard and runs workflow sessions through OMP RPC. The app package is `_bmad-ui/_bmad-ui/`. Release discovery reads the user fork `digi4care/bmad-ui`; no app files are changed by the profile manager. |
| Project BMAD state | Project root `_bmad/` and `_bmad-output/` | User project data, not profile payload | Holds project setup, planning artifacts, stories, and implementation output. The profile does not create `_bmad/`. |

The profile `.gitignore` excludes `_bmad-ui/`; the app changes therefore live in the separate checkout, not in the profile package commit. The profile and app maps are separate for the same reason:

- [Profile map](../floorplan/index.html)
- [bmad-ui map](../_bmad-ui/floorplan/index.html)

Floorplan output is generated locally and ignored by Git. Its app map covers 101 code files; it does not map 1,806 documentation files, 92 configuration files, 64 data files, 15 other files, or one lock file in the checkout.

## Runtime path: profile command to BMAD skills

```mermaid
sequenceDiagram
    participant User
    participant OMP as OMP main session
    participant Extension as agent/extensions/bmad-ui.ts
    participant ReleaseAPI as GitHub Releases API
    participant Loader as agent/bmad-skills.ts
    participant Upstream as Selected BMAD-METHOD tag
    participant Profile as Active profile skills/
    User->>OMP: /omp:bmad [status|install <tag>|update <tag>|remove]
    OMP->>Extension: dispatch profile command
    Extension->>ReleaseAPI: query tags for status/install/update
    ReleaseAPI-->>Extension: published releases (drafts excluded)
    alt status or tags
        Extension-->>User: installed tag/commit, release tags, latest stable marker
    else explicit install or update
        Extension->>Loader: resolve the exact requested tag
        Loader->>Upstream: clone and resolve tag commit
        Loader->>Profile: stage allowlisted skills and ownership manifest
        Note over OMP,Profile: Restart OMP to load skill changes
    else remove
        Extension->>Profile: remove only unchanged manifest-owned entries
    end
```

`agent/release-tags.ts` queries the paginated GitHub Releases API, excludes draft
releases, and identifies the latest stable semantic tag. `/omp:bmad` reports
installed tag and commit; `/omp:bmad tags` lists semantic BMAD-METHOD release
tags and marks the latest stable. `/omp:bmad install <tag>` and
`/omp:bmad update <tag>` use only the explicit tag supplied by the user; neither
command tracks upstream automatically.

`agent/bmad-skills.ts` clones the selected BMAD-METHOD tag and records both its
tag and resolved commit in `.bmad-skills-manifest.json`. It copies only the
allowlisted 26 skills plus the upstream license. `/omp:bmad remove` deletes
only manifest-owned files whose hashes still match; collisions and modified
files are preserved. Legacy manifest schema 1 remains readable for safe
updates/removal.

## bmad-ui release management

`agent/bmad-ui-manager.ts` fetches releases from `digi4care/bmad-ui`. A stable
release is offered only when its release notes contain a range such as
`OMP-Compatible: >=19.4.0 <20.0.0` that includes the installed OMP version.
The selected range is stored in `.bmad-ui-manifest.json` and checked again
before the profile-managed UI starts. A newer OMP version outside that range
does not trigger an automatic UI update; the user must select a compatible tag
or remove the managed checkout.

The UI manager clones selected tags into the active profile agent directory,
verifies `origin`, the exact tag commit, and ownership before updates/removal,
then installs locked dependencies with pnpm 10.19.0. It preserves project-local
checkouts and `<project>/.omp/bmad-ui/` state. The profile-managed checkout
takes precedence at launch; the old project-local checkout search remains a
fallback when no profile-managed release is installed. Updates and removal
refuse tracked or ignored user data; only generated
`_bmad-ui/node_modules/` is permitted by the cleanliness check.

At the time of this change, the latest observed BMAD stable tag was `v7.2.0`.
The latest observed fork release was `v0.2.1`, which lacked the compatibility
declaration and was therefore not an install/update option.

## Runtime path: bmad-ui to OMP RPC

```mermaid
sequenceDiagram
    participant User
    participant Ext as Profile extension
    participant UI as bmad-ui screens
    participant Routes as scripts/server/routes
    participant Session as scripts/server/runtime/sessions.ts
    participant RPC as scripts/server/runtime/omp-rpc.ts
    participant OMP as omp --mode rpc --no-ui
    participant Files as Project and UI state files
    User->>Ext: invoke /omp:bmad-ui
    Ext->>UI: start local dev server with project root and state directory
    User->>UI: start a workflow
    UI->>Routes: POST /api/workflow/run-skill
    Routes->>Routes: validate skill; map legacy UI name; build prompt
    Routes->>Session: create session, prompt file, and log file
    Session->>RPC: launch OMP in project root
    RPC->>OMP: send newline-delimited JSON prompt
    OMP-->>RPC: ready, response, and message frames
    RPC-->>Session: forward frames and completion status
    Session->>Files: persist session state, analytics, prompts, and logs
    UI->>Routes: session event, input, or abort request
    Routes->>Session: continue or cancel the managed session
```

Concrete source path:

1. `agent/extensions/bmad-ui.ts` registers `/omp:bmad` for skill lifecycle,
   `/omp:bmad-ui` for UI launch/release management, and `/omp:bmad-ui-stop`.
   A profile-managed UI checkout takes precedence; otherwise the extension
   searches upward from the project directory for a local checkout. The server
   binds to `127.0.0.1`, receives `BMAD_PROJECT_ROOT`, and is stopped on explicit
   stop or main-session shutdown.
2. `_bmad-ui/_bmad-ui/vite.config.ts` calls `attachApi()` from `scripts/agent-server.ts`; `scripts/server/routes/index.ts` dispatches `/api/*` requests to route modules.
3. UI callers in `src/app.tsx` and workflow/session screens send requests. `scripts/server/routes/workflow.ts` validates skill names, maps legacy UI IDs to installed BMAD skill names, and builds the OMP prompt. Unsupported skill IDs return HTTP 400 before a session starts.
4. `scripts/server/runtime/sessions.ts` creates and tracks a managed runtime session. `scripts/server/runtime/omp-rpc.ts` starts `omp --mode rpc --no-ui`, handles JSONL frames and timeouts, and closes or kills the child when it is aborted or fails.
5. Session input and abort routes are in `scripts/server/routes/sessions.ts`; orchestrator-compatible UI controls are in `scripts/server/routes/orchestrator.ts`. The latter name is a UI/API compatibility boundary; the current execution engine is OMP RPC, not a separate `bmad-orchestrator` script.

## State and filesystem boundaries

| Data | Current location | Who creates it |
|---|---|---|
| Installed BMAD skills and ownership manifest | Active OMP profile agent directory | `/omp:bmad install <tag>` and `/omp:bmad update <tag>`; safely removed by `/omp:bmad remove` |
| Profile-managed bmad-ui source and manifest | Active OMP profile agent directory: `bmad-ui/`, `.bmad-ui-manifest.json` | `/omp:bmad-ui install <tag>` and `/omp:bmad-ui update <tag>`; safely removed by `/omp:bmad-ui remove` |
| BMAD project setup | Project `_bmad/` | BMAD project setup; not created by profile install |
| Planning and implementation artifacts | Project `_bmad-output/` | BMAD workflows and the UI's artifact actions |
| bmad-ui runtime state | `.omp/bmad-ui/` when started by this profile | Profile launcher sets `BMAD_UI_STATE_DIR` |
| Standalone bmad-ui default state | `_bmad-ui/agents/` when no state override is provided | App default in `scripts/server/paths.ts` |
| Session analytics | `<state-dir>/agent-sessions.json` | `scripts/server/analytics/store.ts` |
| Runtime state and logs | `<state-dir>/runtime-state.json` and `<state-dir>/logs/` | `scripts/server/runtime/state.ts` and session routes |

The project root and bmad-ui state directory are separate on purpose: UI logs do not belong inside the checkout, and BMAD project artifacts remain in the project output tree.

## Evidence and limits

| Check | Result | What it establishes |
|---|---|---|
| `bun test tests/release-tags.test.ts tests/bmad-skill-manager.test.ts tests/bmad-profile-extension.test.ts tests/bmad-ui-manager.test.ts` | 19 passed, 0 failed; 57 expectations | BMAD version-tag filtering, explicit tag selection, UI compatibility gating, and managed checkout ownership. |
| `omp-profile update --install-id bmad --source . --version 2.0.0 --config-merge --config-precedence profile --dry-run` | Preview passed; no writes; plan targets `/home/digi4care/.omp/profiles/bmad/agent` | The package payload is discoverable; this did not update the installed profile. |
| Live read-only release discovery through the command handlers | BMAD latest stable `v7.2.0`; bmad-ui latest upstream `v0.2.1`; no OMP-compatible bmad-ui tags | Current GitHub release metadata; neither source was installed. |
| Disposable BMAD payload check | Passed; copied all 26 allowlisted skills from `v7.2.0` (`c978bf8542c3f13f734dc70356266d40514c3a94`) into a temporary agent directory, then removed it | The selected upstream tag contains the expected source payload; no active profile was changed. |
| `npm exec --yes --package=pnpm@10.19.0 -- pnpm --dir _bmad-ui/_bmad-ui run check:types` | Passed | TypeScript type check for the app. |
| `npm exec --yes --package=pnpm@10.19.0 -- pnpm --dir _bmad-ui/_bmad-ui exec vitest run scripts/server/routes/workflow.test.ts scripts/server/runtime/omp-rpc.test.ts` | 2 files, 6 tests passed | Workflow mapping/validation and RPC lifecycle with isolated tests. |
| Profile listing and dry-run | Passed; payload contains bootstrap files, not bundled BMAD skills | Package selection and payload shape, not a real skill setup in a project. |
| Real browser/model smoke | Returned model output and wrote an artifact in a disposable project | UI-to-OMP skill invocation worked for that run. BMAD project bootstrap failed; no configured `_bmad/` project or BMAD workflow log is claimed. |
| UI stop/failure checks | Stop used a fake OMP child; unsupported skill returned HTTP 400 | App cancellation and validation paths, not provider-failure handling against a live workflow. |

The map scanner did not recognize the dynamically registered HTTP routes, so its endpoint sign-in check was **not run**. The map includes manually documented request/RPC edges; it is not a security audit. The workflow path was not verified end to end against a successfully configured BMAD project.
The app map also reports one low-priority maintainability finding: `src/app.tsx` (1,199 lines) and `src/routes/epic.$epicId.tsx` (1,047 lines) each exceed 1,000 lines. This work maps them but does not refactor them; that would be a separate behavior-preserving change.

## Git and Beads record

The profile snapshot commit and the bmad-ui adapter commit were created after the implementation was already present. They record the final files, not intermediate design or review decisions; neither was pushed. Beads issues `ccflow-bmad-v7-workflows-400.1` through `.5` were updated with final evidence after the work. The original close notes were too strong and contained contradictory chronology; the epic is reopened while task `.6` records this documentation and mapping work. Do not treat the old closure timestamps as a contemporaneous implementation log.

The current traceability task is `ccflow-bmad-v7-workflows-400.6`. Its acceptance requires this file, both maps, corrected bmad-ui architecture docs, focused verification, and explicit recording of the setup limitation.

The release-management follow-up is Bead `bmad-l4a` in this profile repository.
The source package is version 2.0.0; the previously confirmed installed profile
was version 1.0.0 and requires a separately authorized profile-package update.
No BMAD skill tag or bmad-ui tag is installed automatically.
