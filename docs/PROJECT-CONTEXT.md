# Project context: BMAD profile and bmad-ui

**Read this before a new session about the BMAD skill procedure or bmad-ui integration.** Status: 2026-12-04. This is a durable project briefing, not a reconstruction of every original implementation decision.

## Current user intent

The user wants profile-wide BMAD and bmad-ui release management by GitHub tag.
Commands must show the installed tag/commit and current release tags; install
and update require an explicit tag; remove must affect only content managed by
the profile. No automatic installs or updates. For bmad-ui, only OMP-compatible
stable release tags are eligible.

The profile release-manager implementation is tracked in Bead `bmad-l4a`.
Keep the profile repository and the separately forked bmad-ui repository as
distinct Git roots. The fork is `digi4care/bmad-ui`.

## Repository boundaries and current history

| Repository | Root and package | Known prior commits | What lives there |
|---|---|---|---|
| Profile | This directory | Implementation snapshot `97cfe366b57da271c1990d12f47315c326c43e03`; trace docs `c8483e141fd12541f3e0037c26036d2382204547` | OMP profile manifest, explicit-tag BMAD skill manager, and profile-scoped bmad-ui release manager/launcher. |
| bmad-ui | Separate Git checkout at `_bmad-ui/`; app package at `_bmad-ui/_bmad-ui/` | OMP RPC integration snapshot `69ed5437cf70adb4bc3606b749f2c5bc55b76d73`; trace docs `c3c5525ad6a04cd5c363dd1bf401be0617273a62` | Dashboard and app runtime. Profile release manager reads the user's fork `digi4care/bmad-ui`; it does not edit or commit that checkout. |

The referenced commits are local; they were not pushed. This context and session-entry documentation is a later follow-up; consult each Git root for its latest commit rather than treating these hashes as current HEADs. The profile `.gitignore` excludes `_bmad-ui/`, so commit app changes in that checkout, not in the profile repository. Beads epic `ccflow-bmad-v7-workflows-400` was reopened for this follow-up; `.6` is closed and `.7` records this session-context work. The earlier `.1`–`.5` notes were retrospective. A real configured BMAD project was not verified.

## BMAD skill lifecycle procedure

Source of truth: [`agent/bmad-skills.ts`](../agent/bmad-skills.ts), registered
by [`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts); release
discovery: [`agent/release-tags.ts`](../agent/release-tags.ts); tests:
`tests/bmad-skill-manager.test.ts`, `tests/bmad-profile-extension.test.ts`,
and `tests/release-tags.test.ts`.

1. Install the profile package into the selected OMP profile. Package
   installation registers the extension; it does not download BMAD skills.
2. `/omp:bmad` (or `/omp:bmad tags`) performs read-only GitHub release
   discovery and reports the installed tag/commit, available semantic
   BMAD-METHOD release tags, and latest stable version.
3. `/omp:bmad install <tag>` installs exactly the selected published tag only
   when BMAD is absent. `/omp:bmad update <tag>` updates to exactly the
   selected tag. Both copy the allowlisted 26 skill directories plus license
   into the active profile and record tag, commit, and entry hashes in
   `.bmad-skills-manifest.json`.
4. The manager stages installation and rolls back on failure. It refuses to
   overwrite unmanaged entries or managed entries modified since the recorded
   install. Restart OMP after install or update.
5. `/omp:bmad remove` removes only unchanged manifest-owned entries; modified
   entries are preserved and remain recorded. It does not remove other skills.
6. Release discovery never installs or updates anything automatically. BMAD
   project `_bmad/` setup and project artifacts under `_bmad-output/` remain
   separate.

## bmad-ui OMP RPC patch and release manager

Profile-side launcher and command registration:
[`agent/extensions/bmad-ui.ts`](../agent/extensions/bmad-ui.ts). The release
manager is [`agent/bmad-ui-manager.ts`](../agent/bmad-ui-manager.ts).

- `/omp:bmad-ui` starts the profile-managed application if installed; otherwise
  it retains the legacy project-local checkout search. `/omp:bmad-ui-stop`
  stops the server. `tags`, `install <tag>`, `update <tag>`, and `remove`
  manage only the profile-owned checkout in the active profile's agent folder.
- Discovery reads releases from `digi4care/bmad-ui`. It offers stable tags
  only when their release notes declare a range such as
  `OMP-Compatible: >=19.4.0 <20.0.0` that includes the installed OMP version.
  Tags without a matching declaration are not install/update options.
- The selected compatibility range is stored in `.bmad-ui-manifest.json` and
  checked before each managed UI launch; an OMP version outside the range
  blocks startup without automatically installing another tag.
- Install/update clone the exact selected tag, verify the release tag commit
  and repository origin, and install the nested app's locked dependencies with
  pnpm 10.19.0. Update/remove refuse modified or otherwise user-owned checkout
  content; only generated `_bmad-ui/node_modules/` is ignored for that check.
- UI project state remains in `<project>/.omp/bmad-ui`; removing the
  profile-managed checkout does not remove project state or project-local
  checkouts.
- During this session the latest observed fork release was `v0.2.1`, but it
  had no OMP compatibility declaration, so the manager correctly does not offer
  it. The latest BMAD stable release observed was `v7.2.0`.

- The UI request path remains: `vite.config.ts` → `scripts/agent-server.ts` →
  `scripts/server/routes/index.ts` → `routes/workflow.ts` →
  `runtime/sessions.ts` → `runtime/omp-rpc.ts` → `omp --mode rpc --no-ui`.
- `POST /api/workflow/run-skill` validates the requested skill, maps legacy UI
  skill IDs to skills available in the active profile, writes the prompt/session
  log, and starts an OMP session. Unknown skills return HTTP 400. UI-compatible
  `/api/orchestrator/*` names remain, but do not launch a separate
  `bmad-orchestrator` process.
- App requires Node.js 24+ and pnpm 10+; focused type and runtime checks are
  documented in the app README and `docs/development-guide-bmad-orchestrator.md`
  (historical filename).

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
