# BMAD Profile

BMAD Method v7.1.0 (MIT) skills are installed on request into the active OMP
profile from a pinned upstream commit. A profile-scoped extension also
integrates the optional project-local bmad-ui application with OMP RPC.

## Intended use

This profile is for OMP users who want the BMAD Method — its advisor/router,
persona skills, and workflow skills for analysis, planning, architecture,
build, review, and testing — available inside one dedicated OMP profile
without touching their other profiles or their projects' global skill sets.

The package does not bundle BMAD skills. Its profile-only `bmad-init` command
downloads the pinned BMAD-METHOD v7.1.0 source and installs an allowlisted set
of 26 skills into the active profile's `skills/` directory:

- `bmad` — the BMad Agent advisor, router, and setup manager.
- `bmod-core-tools` and `bmod-method` — the BMAD core-tools and method
  modules.
- `bmad-agent-*` persona skills and `bmad-*` workflow skills for analysis,
  planning, architecture, development, review, testing, and related workflows.

The download runs only after an explicit command. Skills are copied into the
selected OMP profile, not into the project or other profiles.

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

Profile-specific considerations:

- **Runtime prerequisites.** Git and network access are required when
  initializing or updating the pinned skill set. BMAD helper scripts use
  `uv`; project-local BMAD module install/update flows use Node.js and npm.
- **Explicit profile skill lifecycle.** Run `bmad-init` to install the pinned
  skills, `bmad-update` to refresh files owned by this package, and
  `bmad-remove` to remove unmodified managed files. The commands do not run
  when the profile activates. Restart OMP after initialization or update so
  it reloads the profile skill set. Collisions and user-modified managed files
  are preserved rather than overwritten or deleted.
- **First use is project-local.** BMAD stores project state in `_bmad/`. On
  first use in a project, the `bmad` skill offers setup; installing this
  profile does not create project state.

## Optional bmad-ui integration

The profile provides `/bmad-ui` and `/bmad-ui-stop`. The launcher is available
only while this profile is active. It starts the project's local UI server on
request and stops it when the OMP session shuts down.

Clone bmad-ui into the project and install the nested app's locked dependencies:

```sh
git clone https://github.com/lorenzogm/bmad-ui.git _bmad-ui
npm exec --yes --package=pnpm@10.19.0 -- \
  pnpm --dir _bmad-ui/_bmad-ui install --frozen-lockfile
```

The app requires Node.js 24+ and pnpm 10+. From the project root, start OMP
with this profile and run `/bmad-ui`; the extension prints the local URL. Use
`/bmad-ui-stop` to stop it.

The UI starts workflows through `omp --mode rpc --no-ui`, using the active
profile and project root. Session state is stored in the project's
`.omp/bmad-ui/` directory rather than the checkout. The UI can trigger project
actions, so use it only in a trusted project.

## Updating

After publishing a higher version to the recorded source, check whether the
source has changed, then update the existing installation. `status` reports
source freshness, not whether the package version is higher; verify the
version declared in the source `config.yml`.

```sh
omp-profile status --install-id <install-id>
omp-profile update --install-id <install-id> --version <new-version>
```

The update uses the source recorded for the existing installation by default.
`--version` asserts the exact package version to install. The installer refuses
older versions and updates the existing installation; it does not create a
new installation.

Updating this package refreshes the profile extension and its pinned BMAD
source configuration. Run `bmad-update` to refresh managed skill copies;
updating BMAD modules inside a project remains a separate flow driven by the
`bmad` skill.

## For AI agents

Install the `omp-profile` CLI using the [installer instructions](https://github.com/digi4care/omp-profile-installer), then follow the Installation and Updating sections above. Use the source and target profile specified by the user. For updates, identify the correct existing install ID with `omp-profile profiles list`; ask the user if it’s unclear. Preview installs with `--dry-run`, and install or update only when requested.

## Versioning

This profile follows [Semantic Versioning](https://semver.org): every change
to its payload or metadata bumps `version` in `config.yml` and is
recorded in the one [`CHANGELOG.md`](CHANGELOG.md) beside the
manifest. These versions are independent of the `omp-profile` CLI's own
releases. Use `omp-profile update --install-id <install-id> --version X.Y.Z`
to assert the exact version an update installs.

## Limits

- **Profile-scoped skills.** `bmad-init` installs an allowlisted snapshot only
  into the active profile. Skills installed elsewhere — shared locations or
  project-local directories — remain discoverable in other profiles; this
  package does not hide or remove them.
- **bmad-ui is optional and project-local.** [`lorenzogm/bmad-ui`](https://github.com/lorenzogm/bmad-ui)
  remains a separate application and is not included in the profile payload.
  The profile extension starts a project-local checkout and adapts its
  workflow routes to OMP RPC and the BMAD skills in the active profile.
- **Pinned upstream snapshot.** `bmad-init` and `bmad-update` use the pinned
  BMAD-METHOD v7.1.0 commit. They do not track upstream automatically; a newer
  upstream release requires a package update.
- **Profile-scoped extension.** The package declares only
  `agent/extensions/bmad-ui.ts`; its commands are available only in the
  selected profile. Project-level UI files and BMAD setup remain per-project.
- **Project setup is per project.** BMAD's `_bmad/` state is created on first
  use in each project; this package performs no project setup at install time.

## Source of truth

| File | Contents |
|---|---|
| [`config.yml`](config.yml) | Package manifest: `name`, `version`, `description`, `installable: true` |
| [`CHANGELOG.md`](CHANGELOG.md) | Package version history; one dated entry per `version` bump |
| `agent/config.yml` | OMP overlay installed into the target profile (distinct from the root package manifest); declares the profile-local bmad-ui launcher extension and carries the schema modeline |
| `agent/profile-config.schema.json` | Kit-owned JSON Schema editor aid for the `extensions:` field of `agent/config.yml`; deliberately not a complete OMP config schema |
| `agent/bmad-skills.ts` | Explicit `bmad-init`, `bmad-update`, and `bmad-remove` commands for the pinned profile-local skill set |
| `agent/extensions/bmad-ui.ts` | Starts/stops the project-local bmad-ui server and registers the skill lifecycle commands |

## Session context

For a new session, start with [`docs/PROJECT-CONTEXT.md`](docs/PROJECT-CONTEXT.md). It records the BMAD skill procedure, bmad-ui patch, repo boundaries, Beads history, and remaining gaps.

## Implementation trace

See [`docs/implementation-trace.md`](docs/implementation-trace.md) for the file-level request flow, state locations, tests, local commit history, and evidence. The generated profile and bmad-ui maps are linked there.
