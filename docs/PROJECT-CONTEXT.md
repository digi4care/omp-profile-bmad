# Project context: BMAD profile and bmad-ui

**Read this before a new session about the BMAD skill procedure or bmad-ui integration.** Status: 2026-12-04. This is a durable project briefing, not a reconstruction of every original implementation decision.

## What the user wants to discuss

The next discussion is about the BMAD skill lifecycle procedure and the bmad-ui OMP RPC patch. Do not make another implementation change merely because this file exists; answer the user's current request. The user expects decisions and changes to be traceable in the relevant Git repository and Beads issue.

The original implementation did not have contemporaneous incremental Git/Beads history. The initial commits were snapshots made after implementation. The traceability documents and commits below make the current code understandable; they do not retroactively restore that missing history.

## Repository boundaries and current history

| Repository | Root and package | Known prior commits | What lives there |
|---|---|---|---|
| Profile | This directory | Implementation snapshot `97cfe366b57da271c1990d12f47315c326c43e03`; trace docs `c8483e141fd12541f3e0037c26036d2382204547` | OMP profile manifest, pinned BMAD skill lifecycle, and profile extension. |
| bmad-ui | Separate Git checkout at `_bmad-ui/`; app package at `_bmad-ui/_bmad-ui/` | OMP RPC integration snapshot `69ed5437cf70adb4bc3606b749f2c5bc55b76d73`; trace docs `c3c5525ad6a04cd5c363dd1bf401be0617273a62` | Dashboard, local request handlers, OMP RPC runtime, and app documentation. |

The referenced commits are local; they were not pushed. This context and session-entry documentation is a later follow-up; consult each Git root for its latest commit rather than treating these hashes as current HEADs. The profile `.gitignore` excludes `_bmad-ui/`, so commit app changes in that checkout, not in the profile repository. Beads epic `ccflow-bmad-v7-workflows-400` was reopened for this follow-up; `.6` is closed and `.7` records this session-context work. The earlier `.1`–`.5` notes were retrospective. A real configured BMAD project was not verified.

## BMAD skill lifecycle procedure

Source of truth: [`agent/bmad-skills.ts`](../agent/bmad-skills.ts), registered by [`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts); tests: `tests/bmad-skill-manager.test.ts` and `tests/bmad-profile-extension.test.ts`.

1. Install the profile package into the selected OMP profile. Package installation registers the extension; it does **not** bundle or install the BMAD skill directories.
2. In the main OMP session, run `/omp:bmad-init`. The extension fetches the pinned BMAD-METHOD source commit `d3861524fe06d70d3acfe28e993b6671f50ee022`, verifies the source, and installs the explicit allowlist (26 skill directories plus the license) into the active profile's `skills/` directory.
3. The manager records owned entries and hashes in `.bmad-skills-manifest.json` under that profile's agent directory. It stages installation and rolls back on failure. It refuses to overwrite unmanaged entries or managed entries modified since the recorded install.
4. Restart OMP after `/omp:bmad-init` or `/omp:bmad-update` so the new skills load.
5. `/omp:bmad-update` uses the same pinned source and managed-file protections. It is not an implicit upstream-version update; changing the pin requires an intentional source/version change.
6. `/omp:bmad-remove` removes only entries whose current contents still match the ownership manifest. Modified entries are preserved and remain recorded; unmanaged skills are not removed.

This is profile-level skill installation only. It does not create project `_bmad/` setup or project artifacts under `_bmad-output/`.

## bmad-ui OMP RPC patch

Profile-side launcher: [`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts).

- `/omp:bmad-ui` and `/omp:bmad-ui-stop` are main-session commands. The extension searches upward from the project directory for a direct bmad-ui package or a bmad-method-ui checkout with a nested `_bmad-ui` app.
- It requires app dependencies to be installed, starts `npm run dev -- --host 127.0.0.1`, passes `BMAD_PROJECT_ROOT` and (for the nested checkout) `BMAD_UI_STATE_DIR=<project>/.omp/bmad-ui`, then stops the process group on explicit stop or main-session shutdown.
- The UI request path is: `vite.config.ts` → `scripts/agent-server.ts` → `scripts/server/routes/index.ts` → `routes/workflow.ts` → `runtime/sessions.ts` → `runtime/omp-rpc.ts` → `omp --mode rpc --no-ui`.
- `POST /api/workflow/run-skill` validates the requested skill, maps legacy UI skill IDs to skills available in the active profile, writes the prompt/session log, and starts an OMP session. Unknown skills return HTTP 400. UI-compatible `/api/orchestrator/*` names remain, but do not launch a separate `bmad-orchestrator` process.
- Session controls and output use the session routes/runtime. Project artifacts are read under `_bmad-output/`; the profile's UI state is under `.omp/bmad-ui`. Standalone app runs default to `_bmad-ui/agents/`.
- The app requires Node.js 24+ and pnpm 10+; focused type and runtime checks are documented in the app README and `docs/development-guide-bmad-orchestrator.md` (historical filename).

## Evidence and known gaps

- Profile checks: 5 tests passed, 18 assertions (`bun test tests/bmad-profile-extension.test.ts tests/bmad-skill-manager.test.ts`).
- App checks: type-check passed; 6 focused workflow/RPC tests passed. pnpm was invoked through `npm exec --package=pnpm@10.19.0` because pnpm was not installed globally.
- Both generated maps built and opened. The profile map covers 11 files; the bmad-ui code map covers 101 code files. The app map deliberately omits 1,806 documentation files and other non-code files.
- A real model-backed browser smoke returned output and wrote an artifact in a disposable project, but BMAD project bootstrap did not complete. There is no verified end-to-end run against a configured `_bmad/` project.
- The route scanner did not recognize the dynamically attached API routes; its endpoint-sign-in check was not run. This is not a security review. The launcher binds to loopback; do not expose the dev server to a network.
- The app map's one low-priority maintainability finding is `src/app.tsx` (1,199 lines) and `src/routes/epic.$epicId.tsx` (1,047 lines). They were mapped, not refactored.

## Start here in a future session

1. Read this file, then [`implementation-trace.md`](implementation-trace.md) for the source-by-source flow and chronology, and [`_bmad-ui/docs/index.md`](../_bmad-ui/docs/index.md) for app documentation.
2. Use the source and tests linked above for questions about behavior; do not infer original chronology from the snapshot commits.
3. Before changing either repo, identify the relevant Beads issue and Git root. Keep the two repositories separate and record verification in the task.
4. The user wants to discuss the procedure and patch. Let the user's current question set the scope; do not assume approval for further code changes.
