# BMAD Profile

This profile exists so you can work through the BMad Method in ordinary OMP conversation without memorizing which role, skill, command, or tool to invoke. It makes the current BMad route the governing method and uses OMP capabilities only when that route calls for them.

## Intended use

Describe your goal naturally. When the installed BMad Core Tools are present, the main OMP agent consults the current BMad router and relevant installed skills, checks project-local `_bmad/` state when available, and proceeds on the smallest suitable route. You do not need to name or invoke a skill or slash command. The route is explained only when it helps you decide or act.

`/omp:bmad` is an administration command for BMAD runtime modules in this OMP profile. It does not start project workflows or create project `_bmad/` state. The profile neither bundles the upstream skills nor keeps a static skill-name allowlist.

## Roles

- **Main OMP agent:** follows the installed BMad router and coordinates the selected skills, project state, and OMP execution capabilities.
- **Native OMP Advisor:** an independent, read-only turn reviewer configured by `agent/config.yml` and `agent/WATCHDOG.yml`. It can recommend `/bmad:status` or `/bmad:resume` when useful, but cannot run them, route instead of the primary agent, execute project work, or approve actions.
- **OMP task workers:** this profile defines seven namespaced BMAD task-agent wrappers for the analyst, PM, PO, architect, dev, UX designer, and QA/TEA personas. The main agent selects them via OMP `task.agent` when the BMad route benefits from persona-specific delegation; these workers are not BMad persona skills. The native OMP task agents remain available and are not replaced.

The native Advisor is enabled by default (`advisor.enabled: true` in `agent/config.yml`). Use `/advisor status` to check it, or `/advisor off` to disable it for the current session. A new OMP session returns to the profile's default-on setting; `omp --advisor` explicitly enables it at startup. The Advisor controls are not prerequisites for normal BMAD chat routing.

## Routing and coordination

- **Knowledge and workflow:** use the current installed BMad router and load specialist/workflow skills on demand. Module and skill names are discovered at runtime.
- **Project continuity:** use the project's current BMAD artifacts as the source for active work, decisions, scope, and approvals. Do not replace them with chat recollection or duplicate global OMP memory.
- **Parallel work:** delegate only genuinely independent work to OMP task agents, passing the selected BMad method, boundaries, and acceptance criteria.
- **Tools and integrations:** use OMP browser, web search, LSP, MCP, shell, and other tools only when the task needs them. For authorized code changes, follow the Git preflight, attribution, branch/worktree, commit, and publication rules in `agent/RULES.md` alongside BMAD—including when work starts through a helper command or delegated worker. External upstream contributions retain their separate publication-approval rules.
- **Planning and gates:** use OMP Plan Mode only when it helps the task. OMP tool approvals and BMAD project approvals are separate and both apply when relevant.
- **Memory and long-running work:** OMP memory, goal, or loop features may support execution but must not become a second source of project workflow state.
- **Runtime enforcement:** TTSR or extension checks are appropriate only for narrow, machine-checkable constraints; ordinary profile guidance is not a technical hard gate.

The profile keeps routing adaptive: a small, clear task should not be forced through a large planning ceremony, while a risky or cross-cutting task must use the planning and approval steps required by its BMad workflow and project artifacts.

## BMAD helper commands

- `/bmad:status` gives a concise, read-only view of the current project's active BMAD work, decisions, blockers, and next step.
- `/bmad:resume` reconstructs and continues one clearly active BMAD task from project artifacts and its configured tracker; if the next step or approval state is ambiguous, it asks instead of guessing.
- These project-work commands are separate from `/omp:bmad`, which manages BMAD modules in the profile.

## Approval boundaries

The primary agent must pause at any approval gate required by the active BMad workflow or project artifact. A tentative proposal or silence is not approval. OMP's separate tool-approval system governs whether a tool may execute; it does not satisfy a project decision gate. The Advisor and the post-update review are read-only and cannot approve implementation.

After `/omp:bmad update` actually changes installed modules, the manager runs one read-only OMP ephemeral model review against the current profile rules and the changed modules' installed skill contents. It uses the active primary model, sends the current conversation snapshot to that provider, disables tools, and reports the result without adding the review turn to session history. This is an additional model call, not the native Advisor model, a deterministic test suite, or proof that runtime behavior passed. No-op or failed updates do not trigger it; unsupported hosts, missing skill files, oversized input, or provider errors are reported as review-unavailable rather than a pass.

## BMAD module management

```text
/omp:bmad help
/omp:bmad modules
/omp:bmad
/omp:bmad tags method,creative
/omp:bmad install method,creative,toolsmith
/omp:bmad install bmad-code-org/bmad-method-test-architecture-enterprise/skills
/omp:bmad install bmad-code-org/bmad-module-game-dev-studio
/omp:bmad install owner/repo/path
/omp:bmad update method
/omp:bmad remove creative
```

Each selected source is passed to the upstream installer. The manager stages
its output, validates lock metadata, and promotes discovered skills into the
active OMP profile's `skills/` directory. Shared skill ownership is recorded
so removing one module does not remove skills still owned by another.

This package manages neither BMAD scaffolds nor bmad-ui. The bmad-ui project has
its own repository and installation workflow. BMAD project setup and `_bmad/`
state remain per project.

`/omp:bmad install` and `/omp:bmad update` refresh profile skills only; they
do not refresh `_bmad/` scripts inside individual projects. After a profile
update, existing projects can therefore report `_bmad/` scripts as stale or
out of date until you run `bmad setup` in that project via the `bmad` skill.

## Installation

Requires the `omp-profile` CLI (see the
[`omp-profile-installer`](https://github.com/digi4care/omp-profile-installer)
repository for install instructions). Set `PROFILE_SLUG` to the name in
`config.yml` (`bmad`), `PROFILE_SOURCE` to the package source (`.` from this
repository root, or `github:OWNER/REPO`), and `OMP_PROFILE` to the target OMP
profile.

```sh
PROFILE_SLUG=bmad
PROFILE_SOURCE=.
OMP_PROFILE=your-omp-profile

# Preview the planned changes first
omp-profile install --profile "$PROFILE_SLUG" \
  --source "$PROFILE_SOURCE" \
  --target-profile "$OMP_PROFILE" --dry-run

# Install for real
omp-profile install --profile "$PROFILE_SLUG" \
  --source "$PROFILE_SOURCE" \
  --target-profile "$OMP_PROFILE"
```

## Profile-specific considerations

- **Runtime prerequisites.** Git, Node.js 22+, npm/npx, and network access are
  required to install or update modules through the official installer.
  GitHub CLI (`gh`) authentication is used as a fallback if the anonymous API
  rate-limits stable-tag lookup.
- **Module lifecycle.** `/omp:bmad` status/tags are read-only. Install/update
  resolve stable tags when invoked. On an unmanaged skill collision they abort
  before writes, list all conflicting `skills/<name>` directories, and explain
  how to back them up or use a clean profile. Modified and unmanaged skills are
  preserved; `remove` acts immediately and deletes only unchanged manager-owned
  skills no remaining module owns. Restart OMP after skill changes.
- **No project scaffolding.** Installing this profile does not create project
  `_bmad/` state. BMAD's project setup remains a separate, project-local action.
- **No automatic updates.** The profile neither polls nor updates upstream
  sources in the background.

## Updating

After publishing a higher version to the recorded source, check whether the
source has changed, then update the existing installation. `status` reports
source freshness, not whether the package version is higher; verify the
version declared in the source `config.yml`.

```sh
omp-profile status --install-id <install-id>
omp-profile update --install-id <install-id> --version <new-version>
```

Package updates refresh the manager, not selected BMAD modules. Use
`/omp:bmad update [module]` to update runtime modules explicitly. BMAD modules
inside a project remain a separate flow driven by the `bmad` skill.

## For AI agents

Install the `omp-profile` CLI using the
[installer instructions](https://github.com/digi4care/omp-profile-installer),
then follow the Installation and Updating sections above. Use the source and
target profile specified by the user. For updates, identify the correct
existing install ID with `omp-profile profiles list`; ask the user if it is
unclear. Preview installs with `--dry-run`, and install or update only when
requested.

## Versioning

This profile follows [Semantic Versioning](https://semver.org): every change
to its payload or metadata bumps `version` in `config.yml` and is recorded in
the one [`CHANGELOG.md`](CHANGELOG.md) beside the manifest. These versions are
independent of the `omp-profile` CLI's own releases. Use
`omp-profile update --install-id <install-id> --version X.Y.Z` to assert the
exact version an update installs.

## Limits

- **Profile-scoped modules.** `/omp:bmad` discovers skill directories from the
  official installer output; it does not pin a skill allowlist. Only skills
  recorded in the profile manifest are eligible for removal.
- **Separate bmad-ui project.** This package does not install or manage bmad-ui.
- **Project setup is per project.** BMAD's `_bmad/` state is created on first
  use in each project; this package performs no project setup at profile
  install time.

## Source of truth

| File | Contents |
|---|---|
| [`config.yml`](config.yml) | Package manifest: name, version, description, installable flag |
| [`CHANGELOG.md`](CHANGELOG.md) | Package version history |
| [`LICENSE`](LICENSE) | MIT license and copyright attribution |
| `agent/RULES.md` | Main-agent BMAD method and OMP capability-selection policy |
| `agent/config.yml` | OMP overlay declaring the BMAD manager extension and Advisor |
| `agent/WATCHDOG.yml` | Native OMP Advisor roster and read-only tool grant |
| `agent/WATCHDOG.md` | Advisor review criteria for BMad routing and OMP mechanism fit |
| `agent/extensions/bmad-manager/index.ts` | The single extension entrypoint |
| `agent/extensions/bmad-manager/commands/bmad.ts` | `/omp:bmad` adapter and post-update model review |
| `agent/extensions/bmad-manager/application/bmad-module-manager.ts` | BMAD module lifecycle and profile skill ownership |
| `agent/extensions/bmad-manager/domain/module-source.ts` | Source parsing and module identity |
| `agent/extensions/bmad-manager/infrastructure/` | Official installer and GitHub release-tag adapters |

## Docs

For a new session, start with [`docs/PROJECT-CONTEXT.md`](docs/PROJECT-CONTEXT.md).
It records BMAD module lifecycle, the separate bmad-ui checkout boundary,
verification commands, and repository state constraints.

## Credits and licensing

Created by [Chris Engelhard (@digi4care)](https://github.com/digi4care).

This repository's original code and documentation are licensed under the MIT
License; see [`LICENSE`](LICENSE). BMAD modules installed from upstream retain
their respective licenses.
