# BMAD Profile

BMAD Method skills and the optional bmad-ui application are managed by explicit
GitHub release tags. Release discovery is read-only; installing or updating
always requires a tag selected by the user.

## Intended use

This profile provides BMAD's advisor/router, persona skills, and workflow
skills inside one dedicated OMP profile without touching other profiles or
project-global skill sets.

The package does not bundle BMAD skills. `/omp:bmad` checks upstream releases
when invoked and reports the installed tag and commit, published semantic
BMAD-METHOD release tags, and the latest stable version. Manage the allowlisted
set of 26 skills with an explicit tag:

```text
/omp:bmad
/omp:bmad install <tag>
/omp:bmad update <tag>
/omp:bmad remove
```

Installing or updating copies skills only into the active profile. It does not
create project BMAD state or update BMAD modules within a project.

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
  installing/updating BMAD or bmad-ui. BMAD helper scripts use `uv`; bmad-ui
  installation requires Node.js 24+, npm, and pnpm 10+.
- **Explicit profile skill lifecycle.** `/omp:bmad` displays current and
  available releases without changing files. `/omp:bmad install <tag>` installs
  only if BMAD is absent; `/omp:bmad update <tag>` installs exactly that tag;
  `/omp:bmad remove` removes only unchanged files recorded in the manager
  manifest. No automatic updates. Restart OMP after install or update.
- **First use is project-local.** BMAD stores project state in `_bmad/`. On
  first use in a project, the `bmad` skill offers setup; installing this
  profile does not create project state.

## Optional bmad-ui integration

`/omp:bmad-ui` starts the managed UI (or a project-local checkout if none is
managed); `/omp:bmad-ui-stop` stops it. The same command manages releases:

```text
/omp:bmad-ui tags
/omp:bmad-ui install <tag>
/omp:bmad-ui update <tag>
/omp:bmad-ui remove
```

The manager reads releases from `digi4care/bmad-ui` and offers only stable
release tags whose GitHub release notes contain an OMP compatibility range,
for example `OMP-Compatible: >=19.4.0 <20.0.0`. It checks that range against
the installed OMP version. Releases without a valid matching declaration are
not install/update options. No automatic updates.

Installing a UI tag clones it into the active profile and installs its locked
dependencies with pnpm 10.19.0. It does not modify a project-local checkout.
When both exist, the profile-managed checkout takes precedence. The manager
removes only an unchanged profile-managed checkout; project-local checkouts
and project state are preserved.

The explicit UI install command runs `pnpm install --frozen-lockfile` and its
package lifecycle scripts for the selected release. Install only releases you
trust.

The app requires Node.js 24+ and pnpm 10+. Its workflows use OMP RPC with the
active profile and project root. Session state remains per project in
`.omp/bmad-ui/`. The UI can trigger project actions; use it only in a trusted
project.

The selected compatibility range is stored in the profile manifest and checked
on each launch. If the OMP version falls outside it, the UI will not start until
you explicitly install or update to a compatible tag, or remove the managed UI.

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

Updating this package refreshes the release manager, not the selected BMAD or
bmad-ui release. Run `/omp:bmad update <tag>` or `/omp:bmad-ui update <tag>` to
update the explicitly managed source. Updating BMAD modules inside a project
remains a separate flow driven by the `bmad` skill.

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

- **Profile-scoped skills.** `/omp:bmad install <tag>` installs an allowlisted
  snapshot only into the active profile. Skills installed elsewhere — shared
  locations or project-local directories — remain discoverable in other
  profiles; this package does not hide or remove them.
- **bmad-ui is separate source.** The profile manager fetches releases from
  [`digi4care/bmad-ui`](https://github.com/digi4care/bmad-ui) and installs a
  selected compatible tag into the active profile. The app is not bundled in
  this package. Project-local checkouts and the project's `.omp/bmad-ui/` state
  remain separate.
- **No automatic release changes.** Commands discover current GitHub releases
  on request; install and update require an explicit tag. UI tags without a
  matching OMP compatibility declaration are rejected.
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
| `agent/bmad-skills.ts` | `/omp:bmad` status, release discovery, exact-tag install/update, and safe removal for profile-local BMAD skills |
| `agent/release-tags.ts` | Read-only GitHub release discovery, stable-tag selection, and OMP range filtering |
| `agent/bmad-ui-manager.ts` | Profile-managed bmad-ui exact-tag install/update/remove with clean-checkout ownership checks |

## Session context

For a new session, start with [`docs/PROJECT-CONTEXT.md`](docs/PROJECT-CONTEXT.md). It records the BMAD skill procedure, bmad-ui patch, repo boundaries, Beads history, and remaining gaps.

## Implementation trace

See [`docs/implementation-trace.md`](docs/implementation-trace.md) for the file-level request flow, state locations, tests, local commit history, and evidence. The generated profile and bmad-ui maps are linked there.
