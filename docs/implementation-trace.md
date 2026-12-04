# BMAD profile and bmad-ui implementation trace

This document is the versioned entry point for understanding the integration. It describes the checked-in code, its boundaries, the checks run, and the work that remains unverified. It is not a claim that the original implementation had an incremental audit trail.

## Repository boundaries

| Part | Location | Git boundary | Responsibility |
|---|---|---|---|
| OMP profile package | This repository root | Profile repository; initial snapshot commit `97cfe366b57da271c1990d12f47315c326c43e03` | Registers profile commands and installs pinned BMAD skills only on request. |
| bmad-ui checkout | `_bmad-ui/` | Separate checkout, pinned base `be7fdf8c1771e376b15e366430aee9ae3cf0d40f`; local integration commit `69ed5437cf70adb4bc3606b749f2c5bc55b76d73` | Serves the dashboard and runs workflow sessions through OMP RPC. The app package is `_bmad-ui/_bmad-ui/`. |
| Project BMAD state | Project root `_bmad/` and `_bmad-output/` | User project data, not profile payload | Holds project setup, planning artifacts, stories, and implementation output. The profile does not create `_bmad/`. |

The profile `.gitignore` excludes `_bmad-ui/`; the app changes therefore live in the separate checkout, not in the profile package commit. The profile and app maps are separate for the same reason:

- [Profile map](../floorplan/index.html)
- [bmad-ui map](../_bmad-ui/floorplan/index.html)

Floorplan output is generated locally and ignored by Git. Its app map covers 101 code files; it does not map 1,806 documentation files, 92 configuration files, 64 data files, 15 other files, or one lock file in the checkout.

## Runtime path: profile command to skill

```mermaid
sequenceDiagram
    participant User
    participant OMP as OMP main session
    participant Extension as agent/extensions/bmad-ui.ts
    participant Loader as agent/bmad-skills.ts
    participant Upstream as Pinned BMAD-METHOD commit
    participant Profile as Active profile skills/
    User->>OMP: invoke /omp:bmad-init
    OMP->>Extension: registered profile command
    Extension->>Loader: resolve getAgentDir() and install
    Loader->>Upstream: verify tag and fetch allowlisted paths
    Loader->>Profile: install managed skills and ownership manifest
    Note over OMP,Profile: Restart OMP to load the new skills
```

`agent/bmad-skills.ts` pins commit `d3861524fe06d70d3acfe28e993b6671f50ee022`, verifies the upstream tag, and copies only allowlisted skills and the upstream license. `/omp:bmad-update` uses the same pinned source; `/omp:bmad-remove` deletes only unmodified files recorded as owned. The manifest is `.bmad-skills-manifest.json` under the active profile agent directory. Collision and modified-file behavior is covered by `tests/bmad-skill-manager.test.ts`.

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

1. `agent/extensions/bmad-ui.ts` registers `/omp:bmad-ui`, `/omp:bmad-ui-stop`, and the three skill commands. It finds the checkout by walking upward from the project directory, starts its dev server bound to `127.0.0.1`, passes `BMAD_PROJECT_ROOT`, and stops the server on explicit stop or main-session shutdown.
2. `_bmad-ui/_bmad-ui/vite.config.ts` calls `attachApi()` from `scripts/agent-server.ts`; `scripts/server/routes/index.ts` dispatches `/api/*` requests to route modules.
3. UI callers in `src/app.tsx` and workflow/session screens send requests. `scripts/server/routes/workflow.ts` validates skill names, maps legacy UI IDs to installed BMAD skill names, and builds the OMP prompt. Unsupported skill IDs return HTTP 400 before a session starts.
4. `scripts/server/runtime/sessions.ts` creates and tracks a managed runtime session. `scripts/server/runtime/omp-rpc.ts` starts `omp --mode rpc --no-ui`, handles JSONL frames and timeouts, and closes or kills the child when it is aborted or fails.
5. Session input and abort routes are in `scripts/server/routes/sessions.ts`; orchestrator-compatible UI controls are in `scripts/server/routes/orchestrator.ts`. The latter name is a UI/API compatibility boundary; the current execution engine is OMP RPC, not a separate `bmad-orchestrator` script.

## State and filesystem boundaries

| Data | Current location | Who creates it |
|---|---|---|
| Installed BMAD skills and ownership manifest | Active OMP profile agent directory | `/omp:bmad-init` and `/omp:bmad-update`; removed safely by `/omp:bmad-remove` |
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
| `bun test tests/bmad-profile-extension.test.ts tests/bmad-skill-manager.test.ts` | 5 passed, 0 failed; 18 expectations | Profile command registration and skill ownership behavior. |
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
