# Changelog

## [4.6.3] - 2026-12-24

### Fixed

- Explain in `/omp:bmad` help and install/update success notices that project `_bmad/` scripts are per-project and refreshed via `bmad setup`, so profile module updates no longer leave users with unexplained stale-script warnings; document this distinction in the README.

## [4.6.2] - 2026-12-23

### Changed

- Require an explicitly selected task/story/epic branch and a clean merge worktree; preserve unrelated changes by isolating the merge.

## [4.6.1] - 2026-12-23

### Changed

- Require a completed PR diff review before merge, report findings or a no-findings result, resolve review findings, and verify checks before authorized merge.

## [4.6.0] - 2026-12-23

### Changed

- Require a dedicated feature branch per task and make baseline-based attribution
  include task-related extension/tool output in selective local commits.
- Remove the structured GitHub PR runtime guard and its dedicated test suite; keep
  Git lifecycle guidance in the profile rules without intercepting PR tool calls.

## [4.5.0] - 2026-12-21

### Added

- Add the approved BMAD agent harness design: seven namespaced `bmad-*`
  task-agent wrappers (`bmad-analyst`, `bmad-pm`, `bmad-po`, `bmad-architect`,
  `bmad-dev`, `bmad-ux-designer`, `bmad-qa`) under the profile `agent/agents/`,
  each autoloading the canonical BMAD persona skill rather than copied prompt
  text; BMAD main dispatches persona work through `task.agent` while OMP
  built-in agents remain available and unchanged.
- Require persona wrappers to fail visibly with a clear install hint when a
  required BMAD skill (such as `bmad-tea`) is missing, instead of silently
  running without persona content (OMP otherwise ignores unknown
  `autoloadSkills` names).
- Carry a tracked TEA source pin in the BMAD manager: the official TEA
  repository source selector resolves to the exact tag `v4.10.3` and commit
  `c54253c304c812c7e6ac8a313378a526b019c73d`; a clean fresh runtime install
  from that pin is not yet verified, as a prerequisite for the QA persona
  wrapper.

## [4.4.0] - 2026-12-20

### Added

- Add a profile-extension guard in `bmad-manager` for direct structured
  `github` tool calls (`pr_create`, `pr_update`, and `pr_push`) that blocks
  default-branch (`main`/`master`/`trunk` or resolved default) and
  ambiguous-repository/target calls before the executor runs.
- Prompt synchronously on dirty or untracked state with `proceed`, `isolate`
  (currently stops the call), or `stop`, and require an interactive exact-target
  confirmation for every supported PR write; calls without UI or without
  confirmation are blocked, and overlapping supported PR calls per repository
  are serialized until `tool_result`.
- Document the guard's narrow boundary and explicit bypasses (direct Git/`gh`
  or Bash/eval/commit writes, selective-commit attribution, user bang commands,
  extension/MCP subprocesses, other GitHub operations, and OMP internal
  isolated-task apply-back) without claiming the general Git policy or commits
  are hard-gated.

## [4.3.0] - 2026-12-20

### Added

- Add a canonical Git preflight, read-only Git Steward (`proceed`/`isolate`/`stop`),
  and closeout contract for primary and delegated file-writing workers, and bind
  authorized BMAD code work to the repository Git lifecycle without bypassing
  BMAD scope or approval gates.
- Add a sequential single-writer policy: authorized task/feature branches (never
  the default branch), one reused worktree and one active task/PR per feature,
  and version-pinned OMP 19.8.6 opt-in task-isolation semantics.
- Add story/epic lifecycle gates that distinguish `built`, `done`, and epic
  closure; require proportionate checks and review before a selective, explicitly
  authorized local commit; and require separate explicit authorization for push,
  PR creation/updates, and merge, reusing the same authorized PR for retested
  review fixes.
- Route Murat only for high-risk, test-architecture, NFR, or traceability work
  and Clio only for creative/non-code work, leaving routine stories on the core
  route and product UX with Sally.

## [4.2.0] - 2026-12-15

### Added

- Add `/bmad:status` for a read-only current-project BMAD status and
  `/bmad:resume` to continue one clearly active task from existing project
  state, without guessing among ambiguous work.
- Let the read-only Advisor recommend one of those helpers when it addresses a
  concrete BMAD reorientation need; it never invokes commands.

### Changed

- Route authorized BMAD code changes through the repository Git lifecycle,
  including work started through a BMAD helper command or skill, while
  preserving BMAD scope, workflow steps, approval gates, and
  external-contribution boundaries.

## [4.1.2] - 2026-12-11

### Added

- Add an MIT license and credit the profile creator in the README.

## [4.1.1] - 2026-12-11

### Changed

- Document the native Advisor's default-on setting and session-level controls
  in the profile README.
- Include Markdown reference files from updated skills in the bounded post-update review.

## [4.1.0] - 2026-12-11

### Changed

- Map ordinary BMAD conversation to the appropriate OMP skills, tools, task
  agents, project artifacts, and approval boundaries without making them
  competing workflows.
- Trigger a bounded, read-only ephemeral model review after successful BMAD
  module updates that change installed skills; report unavailable reviews
  without claiming a pass.
- Document that the post-update review uses the active primary model and is
  not a deterministic test suite or runtime proof.

## [4.0.6] - 2026-12-11

### Added

- Enable OMP's native Advisor with BMAD-aware turn-review guidance; keep the
  conversational BMad router as the primary route and surface only actionable
  advisor notes.
- 4.0.6 had BMAD-aware turn review but no post-update scenario-review
  implementation; that was added in 4.1.0.

## [4.0.5] - 2026-12-11

### Changed

- Make the installed BMad router an implicit chat advisor for substantive
  requests; route internally, show the route only when useful, and clarify
  that `/omp:bmad` manages modules rather than starting project workflows.

## [4.0.4] - 2026-12-11

### Changed

- Make substantive work BMad-governed while allowing adaptive, right-sized
  routing; preserve project decisions and approval gates, coordinate supporting
  skills/tools, and distinguish `/omp:bmad` module management from project work.

## [4.0.3] - 2026-12-11

### Changed

- Require substantive work in this profile to follow an installed BMAD agent,
  skill, or workflow; stop rather than silently fall back to a generic process.

## [4.0.2] - 2026-12-06

### Fixed

- Report every unmanaged profile-skill conflict before making changes and give
  backup/move guidance while leaving existing skill directories untouched.
- Pin official-installer selectors to resolved stable tags, including custom sources.
- Use authenticated GitHub CLI lookup when the anonymous GitHub API is rate-limited.
- Pin Core Tools to the profile tag and report install progress before staging.

## [4.0.1] - 2026-12-06

### Added

- Add `/omp:bmad help` to explain module selection, profile scope, lifecycle
  effects, preservation behavior, and runtime prerequisites.
- Add `/omp:bmad modules` with current module descriptions and selectors; the
  informational catalog does not restrict custom sources.

## [4.0.0] - 2026-12-06

### Changed

- Route BMAD runtime-module lifecycle through one extension and the upstream
  headless installer for the Pi target.

### Removed

- Remove profile-managed scaffold and bmad-ui commands; bmad-ui remains a
  separate project and installation.

## [3.1.0] - 2026-12-06

### Added

- Dynamic BMAD module selection through the official `bmad-method` installer,
  with staged promotion and shared skill ownership tracking.
- A separate `/omp:bmad-template` lifecycle for profile-local module scaffolds.

### Changed

- Split BMAD, bmad-ui, and shared release-tag code into focused `agent/`
  directories and register both profile extensions.

### Removed

- The bundled allowlist of BMAD skill names; installer output determines the
  skills managed for each selected module.

## [3.0.1] - 2026-12-05

### Fixed

- Follow GitHub tag pagination links that use numeric repository IDs, restoring
  latest-tag discovery for repositories with large tag histories.

## [3.0.0] - 2026-12-05

### Added

- Install and update commands resolve the newest stable SemVer tag from the
  GitHub Tags API when invoked, then record and verify the tag's commit.
- bmad-ui server restart support.

### Changed

- `/omp:bmad install` and `update` no longer require a tag argument; both use
  the newest stable BMAD tag. bmad-ui install/update behave the same way.
- bmad-ui tag eligibility no longer depends on profile-maintained OMP release
  markers; compatibility behavior belongs to the bmad-ui project.
- Status and tags commands report the installed version and latest stable tag.

### Removed

- Release-note compatibility filtering and compatibility-range checks from the
  profile-managed bmad-ui lifecycle.

## [2.0.0] - 2026-12-04

### Added

- Read-only GitHub release discovery and explicit `install <tag>`,
  `update <tag>`, and managed `remove` operations for BMAD skills and bmad-ui.
- bmad-ui compatibility filtering based on an OMP version range declared in
  the GitHub release notes; the profile-managed checkout installs its locked
  dependencies and preserves project-local state.

### Changed

- Replace `/omp:bmad-init`, `/omp:bmad-update`, and `/omp:bmad-remove` with the
  single `/omp:bmad` release manager. No release installs or updates
  automatically.
- Profile-managed bmad-ui checkouts take precedence over project-local
  checkouts; remove affects only a clean profile-managed checkout.

## [1.0.0] - 2026-12-04

### Changed

- Rename profile-owned slash commands under `/omp:`; the previous unprefixed
  names are no longer registered.

## [0.3.0] - 2026-12-04

### Added

- Explicit `bmad-init`, `bmad-update`, and `bmad-remove` commands that install
  the allowlisted BMAD-METHOD v7.1.0 skills into only the active profile.
- OMP RPC-backed bmad-ui workflows using the active profile and project root,
  plus discovery of the upstream nested checkout layout.

### Changed

- BMAD skills are downloaded from the pinned upstream commit on explicit
  request instead of being bundled in the profile payload.

## [0.2.0] - 2026-12-03

### Added

- Profile-scoped bmad-ui launcher extension with `/bmad-ui` and
  `/bmad-ui-stop`; the UI server is started on request and stopped when the
  OMP session shuts down.
- Documentation for the optional project-local bmad-ui checkout and the
  limits of the launcher (no OMP/BMAD v7 workflow adapter).

## [0.1.0] - 2026-12-03

Initial release.

### Added

- Package manifest (`config.yml`): profile slug `bmad`, version `0.1.0`.
- BMAD-METHOD v7.1.0 (MIT) vendored as 26 profile-local skill bundles under
  `agent/skills/`: the `bmad` advisor/router skill, `bmod-core-tools`,
  `bmod-method`, the `bmad-agent-*` persona skills, and the `bmad-*`
  workflow skills, together with the upstream `LICENSE-BMAD-METHOD`.
- OMP overlay `agent/config.yml` declaring `extensions: []` (no extensions,
  hooks, or custom agents), with the `agent/profile-config.schema.json`
  editor aid.
- Root `README.md` documenting intended use, prerequisites (`uv`, Node/npm
  for module install/update), installation, updating, versioning, and limits
  — including that bmad-ui is not included and that the bundled skills are
  active only while this profile is selected.
