# BMAD Profile

This OMP profile manages BMAD runtime modules in the active profile. Module
installation is delegated to the upstream `bmad-method` installer; the profile
does not bundle skills or maintain a skill-name allowlist.

## Intended use

`/omp:bmad help` explains what each action does and how module sources are
handled. `/omp:bmad modules` shows descriptions and selectors for known current
modules. That list is informational, not an allowlist; custom sources accepted
by the official installer remain selectable.

Substantive work in the active profile is governed by the BMad Method. The
profile's sticky `agent/RULES.md` directs the agent to inspect relevant
project-local BMAD context and recorded decisions, route through the current
installed BMad router, specialist, or workflow, choose a right-sized path, and
preserve required artifacts and approval gates. Other skills and tools may
support that route but do not replace it. This is prompt policy, not a
technical hard gate.

`/omp:bmad` manages BMAD runtime modules in the active OMP profile; it is not
the project-work router and does not create project `_bmad/` state. Project
work follows the installed BMad agent or workflow and the project's own
context.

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
| `agent/config.yml` | OMP overlay declaring the BMAD manager extension |
| `agent/extensions/bmad-manager/index.ts` | The single extension entrypoint |
| `agent/extensions/bmad-manager/commands/bmad.ts` | `/omp:bmad` OMP command adapter |
| `agent/extensions/bmad-manager/application/bmad-module-manager.ts` | BMAD module lifecycle and profile skill ownership |
| `agent/extensions/bmad-manager/domain/module-source.ts` | Source parsing and module identity |
| `agent/extensions/bmad-manager/infrastructure/` | Official installer and GitHub release-tag adapters |

## Session context

For a new session, start with [`docs/PROJECT-CONTEXT.md`](docs/PROJECT-CONTEXT.md).
It records BMAD module lifecycle, the separate bmad-ui checkout boundary,
verification commands, and repository state constraints.
