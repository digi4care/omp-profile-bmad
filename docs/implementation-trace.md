# BMAD profile and bmad-ui implementation trace

This document describes the current checked-in profile lifecycle, repository boundaries, state ownership, verification, and the historical bmad-ui OMP RPC path. Status: 2026-12-05. It does not claim that earlier implementation work had an incremental audit trail.

## Repository boundaries

| Part | Location | Responsibility |
|---|---|---|
| OMP profile package | This repository root; source version 3.0.1 | Registers lifecycle commands, installs the latest stable BMAD skill tag on request, and manages the profile-owned bmad-ui checkout and server. |
| bmad-ui checkout | `_bmad-ui/`; app package `_bmad-ui/_bmad-ui/` | Separate Git root for the dashboard and app runtime, including OMP RPC integration. The profile reads tags from `digi4care/bmad-ui`; it does not edit app files. |
| Project BMAD state | Project `_bmad/` and `_bmad-output/` | User project data. Profile install does not create or update it. |

The profile `.gitignore` excludes `_bmad-ui/`; changes to the UI app belong in that separate checkout. Earlier local snapshot commits are historical, not assertions about current branch heads: profile `97cfe366b57da271c1990d12f47315c326c43e03`, profile trace `c8483e141fd12541f3e0037c26036d2382204547`, and UI integration `69ed5437cf70adb4bc3606b749f2c5bc55b76d73`.

## Profile commands and tag selection

| Command | Behavior |
|---|---|
| `/omp:bmad` or `/omp:bmad status` | Read-only installed tag/commit and latest stable BMAD tag. |
| `/omp:bmad tags` | Read-only stable BMAD tags. |
| `/omp:bmad install` | Installs latest stable tag only when BMAD is not installed. |
| `/omp:bmad update` | Updates installed skills to the latest stable tag at invocation. |
| `/omp:bmad remove` | Removes only unchanged manifest-owned BMAD skills. |
| `/omp:bmad-ui` or `/omp:bmad-ui start` | Starts the profile-managed UI, or searches for a project-local checkout if none is managed. |
| `/omp:bmad-ui restart`, `stop`; `/omp:bmad-ui-stop` | Restarts or stops the profile-launched server; the second command is a stop alias. |
| `/omp:bmad-ui status`, `tags` | Read-only installed tag/commit and stable bmad-ui tags. |
| `/omp:bmad-ui install`, `update`, `remove` | Manages the profile-owned checkout; install/update use latest stable tag, remove only removes a clean manager-owned checkout. |

`agent/release-tags.ts` reads the paginated GitHub Tags API for `bmad-code-org/BMAD-METHOD` and `digi4care/bmad-ui`. It orders stable semantic-version tags and excludes prerelease and unrelated tags. The profile resolves the newest stable tag only when an explicit install/update command is invoked; there is no background polling or automatic update. Downloaded source commits are checked against the GitHub tag response before installation.

## BMAD skill lifecycle

`agent/bmad-skills.ts` owns `/omp:bmad`. It downloads the selected stable BMAD tag, copies only the allowlisted 26 skill directories plus upstream license, and stores the source tag/commit and entry hashes in `.bmad-skills-manifest.json` under the active profile agent directory. Installs/updates are staged and roll back on failure. Unmanaged collisions and modified managed entries are preserved. Removal is offline and affects only unchanged manifest-owned content. Project `_bmad/` setup remains a separate BMAD skill flow.

## bmad-ui profile lifecycle

`agent/bmad-ui-manager.ts` stores a profile-owned checkout at `<agent-dir>/bmad-ui/` and tag/commit ownership data in `<agent-dir>/.bmad-ui-manifest.json`. Install/update clone the latest stable tag, verify the GitHub tag commit and origin, install the nested app's locked dependencies with pnpm 10.19.0, then atomically replace the managed checkout. Update/removal refuse modified or otherwise user-owned checkout content. Project-local checkouts and `<project>/.omp/bmad-ui/` state remain untouched.

The profile does not parse `OMP-Compatible` release-note markers, store a compatibility range, or decide whether a BMAD/UI pairing works. Runtime compatibility and UI behavior belong to the separate bmad-ui project. This profile manages source lifecycle and server controls only.

## bmad-ui request path

The historical OMP RPC integration still follows this path:

```mermaid
sequenceDiagram
    participant User
    participant Ext as Profile extension
    participant UI as bmad-ui app
    participant Routes as scripts/server/routes
    participant Session as scripts/server/runtime/sessions.ts
    participant RPC as scripts/server/runtime/omp-rpc.ts
    participant OMP as omp --mode rpc --no-ui
    participant Files as Project and UI state
    User->>Ext: /omp:bmad-ui start or restart
    Ext->>UI: start local server with project root and state directory
    User->>UI: start a workflow
    UI->>Routes: POST /api/workflow/run-skill
    Routes->>Routes: validate skill; map legacy UI name; build prompt
    Routes->>Session: create session, prompt, and log
    Session->>RPC: launch OMP in project root
    RPC->>OMP: send newline-delimited JSON prompt
    OMP-->>RPC: response and message frames
    RPC-->>Session: forward frames and completion status
    Session->>Files: persist session state, analytics, prompts, and logs
    UI->>Routes: session event, input, or abort request
    Routes->>Session: continue or cancel the managed session
```

Concrete app path: `_bmad-ui/_bmad-ui/vite.config.ts` calls `attachApi()` from `scripts/agent-server.ts`; `scripts/server/routes/index.ts` dispatches `/api/*` requests. `scripts/server/routes/workflow.ts` validates skill names, maps legacy UI IDs to skills in the active profile, and builds the OMP prompt. Unsupported IDs return HTTP 400 before a session starts. `scripts/server/runtime/sessions.ts` creates and tracks a managed runtime session; `scripts/server/runtime/omp-rpc.ts` starts OMP, handles JSONL frames and timeouts, and closes or kills the child on abort/failure. Orchestrator-compatible route names are a UI/API compatibility boundary; execution uses OMP RPC, not a separate `bmad-orchestrator` process.

## State and filesystem boundaries

| Data | Location | Lifecycle owner |
|---|---|---|
| BMAD skills and ownership manifest | Active OMP profile agent directory: `skills/`, `.bmad-skills-manifest.json` | `/omp:bmad install/update/remove` |
| Profile-managed bmad-ui checkout and manifest | Active OMP profile agent directory: `bmad-ui/`, `.bmad-ui-manifest.json` | `/omp:bmad-ui install/update/remove` |
| BMAD project setup/artifacts | Project `_bmad/`, `_bmad-output/` | BMAD project workflows, not profile install |
| bmad-ui runtime state | `<project>/.omp/bmad-ui/` when launched by this profile | Profile launcher sets the state directory |
| Session logs/analytics | UI state directory | bmad-ui runtime |

The project root and UI state directory are separate: session logs do not belong inside the checkout, and BMAD project artifacts remain in the project output tree.

## Verification and limits

- `bun test tests/release-tags.test.ts tests/bmad-skill-manager.test.ts tests/bmad-profile-extension.test.ts tests/bmad-ui-manager.test.ts`: 18 passed, 58 expectations across four focused files. Includes numeric GitHub repository-ID pagination.
- `omp-profile list --source .` reported package 3.0.1; `omp-profile install --profile bmad --source . --dry-run --agent-dir <temporary>` previewed the payload and extension registration.
- Full BMAD profile lifecycle E2E used the installed package in a disposable HOME/profile. Live GitHub returned 173 tags across two API paths; status, latest install, duplicate-install refusal, idempotent update, remove, previous stable install, update `v7.1.0` → `v7.2.0`, and final remove all passed. Temporary state was cleaned and the installed profile was untouched.

Prior bmad-ui app validation (2026-12-04): type check passed; six focused workflow/RPC tests passed. A prior browser/model smoke returned output and wrote an artifact in a disposable project, but BMAD project bootstrap did not complete; no configured `_bmad/` end-to-end run is claimed. The route scanner did not recognize dynamically attached HTTP routes, so its endpoint sign-in check was not run; this is not a security review. The launcher binds to loopback; do not expose the dev server to a network.

## Beads and Git record

The current lifecycle implementation is tracked by profile-local Bead `bmad-78x`. Earlier profile release-manager planning bead `bmad-l4a` predates the latest-stable-tag decision. Beads work does not itself authorize a Git commit. Keep Beads and Git activity in this profile root separate from the bmad-ui checkout. See [`PROJECT-CONTEXT.md`](PROJECT-CONTEXT.md) for session entry and the user-approved scope.
