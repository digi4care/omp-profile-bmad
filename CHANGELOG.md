# Changelog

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
