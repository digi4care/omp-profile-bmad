# OMP ↔ BMAD agent harness — design and decision record

**Date:** 2026-12-21
**Status:** Recording artifact — direction, gaps, and design decisions confirmed;
the seven-wrapper namespaced design in §4 is **user-approved (2026-12-21)**.
Implementation is a separate task: this document records **partial
implementation/test evidence only** — the pinned TEA source selector, the
passed focused pin test, and the 58/0 focused OMP discovery/selection/rules
suite (see §7, §9). That evidence does not establish that wrappers exist or
work: the all-seven acceptance scope (Bead .9) and clean-source TEA
reproducibility remain **open and unverified**.

## 1. Purpose

Record, durably, the approved product objective for the BMAD profile/harness
and the gap between what merged PR #4 (`c65e2a3`, branch `main`) delivered and
that objective, so the agent layer is not lost again in later sessions.

Historical source: session `01a24c87-1bf8-71e9-a78f-801defbe5baa`, turns 60–66.
Turn 65 proposed thin OMP wrappers around the existing BMAD persona skills and
BMAD main dispatch through `task.agent`. The user's 2026-12-21 decisions settle
both open questions and approve the design in §4; the resolutions are recorded
in §8.

## 2. Confirmed user intent vs delivered state

**Confirmed intent (current, user-stated):** the outcome is a true BMAD
profile/harness — BMAD persona skills dispatched as OMP task agents, with BMAD
main as dispatcher. TEA (Murat) and the rest of the BMAD runtime are needed
for development work, not optional extras. The previous Git guardrails work is
supporting infrastructure, **not** completion of the harness objective.

**Current delivered state (merged PR #4, `c65e2a3`):**

- Package manages BMAD runtime modules in the active OMP profile via
  `/omp:bmad` (extension `agent/extensions/bmad-manager/`).
- It installs/updates/removes upstream BMAD modules and promotes their skills
  into the active profile's `skills/` directory with hash tracking.
- It does **not** define any OMP task agents. `agent/config.yml` registers
  only the `bmad-manager` extension; the package has no `agent/agents/`
  definitions.
- `agent/RULES` describes the BMAD specialist personas as *skills* but does
  not dispatch them as task agents.

**Gap:** the BMAD personas (Mary/analyst, John/PM, Sofia/PO, Winston/architect,
Amelia/dev, Sally/UX designer, Murat/TEA) are available as skills but are not
wired into OMP's `task.agent` dispatch as personas. The harness objective is
therefore unmet.

## 3. OMP v19.8.6 facts (verified against docs/source)

Source package version at the time of study: **4.4.0** (the profile package
version on 2026-12-21; the package has since been bumped to 4.5.0 — see
`docs/PROJECT-CONTEXT.md`). Runtime facts below are from
OMP **v19.8.6** docs and source:

- OMP supports task-agent markdown definitions under
  `getAgentDir()/agents`, selected via `task.agent`.
- Frontmatter `autoloadSkills` loads the named skill content into the agent;
  `skills` limits the skills available to it.
- **Unknown `autoloadSkills` names are silently ignored** — a fail-open hazard
  for a harness that depends on persona skills being present (see §6).
- Native discovery order: project `.omp/agents`, then active
  profile/user `getAgentDir()/agents`, then extension roots, then
  marketplace, then bundled. **First match wins.**

Citations (pinned to v19.8.6):

- `https://github.com/can1357/oh-my-pi/blob/v19.8.6/docs/task-agent-discovery.md`
- `https://github.com/can1357/oh-my-pi/blob/v19.8.6/docs/tools/task.md`
- `https://github.com/can1357/oh-my-pi/blob/v19.8.6/docs/skills.md`
- `https://github.com/can1357/oh-my-pi/blob/v19.8.6/packages/coding-agent/src/task/discovery.ts`
- `https://github.com/can1357/oh-my-pi/blob/v19.8.6/packages/coding-agent/test/task/discovery.test.ts`

## 4. Approved design: namespaced `bmad-*` wrappers

**Approved design:** add thin task-agent definitions named `bmad-analyst`,
`bmad-pm`, `bmad-po`, `bmad-architect`, `bmad-dev`, `bmad-ux-designer`, and
`bmad-qa` (loading the `bmad-tea` persona skill), placed beside (not over)
the unchanged OMP built-in agents. Each
wrapper's frontmatter uses `autoloadSkills` to load its BMAD persona skill;
dispatch routes through a BMAD main agent that hands persona work to the
appropriate wrapper via `task.agent`.

Mapping to existing persona skills (from turn 65, exploratory):

| Wrapper agent | Persona skill | Persona |
|---|---|---|
| `bmad-analyst` | `bmad-agent-analyst` | Mary |
| `bmad-pm` | `bmad-agent-pm` | John |
| `bmad-po` | `bmad-agent-po` | Sofia |
| `bmad-architect` | `bmad-agent-architect` | Winston |
| `bmad-dev` | `bmad-agent-dev` | Amelia |
| `bmad-ux-designer` | `bmad-agent-ux-designer` | Sally |
| `bmad-qa` | `bmad-tea` | Murat |

**Why beside, not over (the alternative):** overriding OMP's built-in agent
names collides with OMP's first-match discovery order, breaks on OMP upgrades,
and makes the profile's behavior depend on shadowing upstream definitions that
can change underneath it. Namespaced `bmad-*` names are stable, greppable, and
leave built-ins untouched. This reasoning was confirmed by the user on
2026-12-21.

## 5. All seven personas (decided)

The user confirmed that TEA/Murat and the rest of the BMAD runtime are needed
for development work — they are not optional extras, and on 2026-12-21 the user
approved the full seven-persona scope: the all-seven mapping in §4 is approved
scope, not a proposal. No narrowing or expansion is authorized without a new
explicit decision.

## 6. Risks

- **Missing-skill fail-open:** because OMP silently ignores unknown
  `autoloadSkills` entries, a persona skill that failed to resolve from the
  lock (see §7 for the now-pinned `bmad-tea` entry) would produce a wrapper
  agent that runs *without* its persona content and no error. Acceptance tests
  must check that each wrapper actually loaded its persona skill, not merely
  that the agent resolves.
- **Discovery shadowing:** if any of the wrapper names ever collides with a
  built-in or marketplace agent name, first-match discovery changes behavior
  silently. The `bmad-*` namespace is chosen to avoid this.
- **Upgrade coupling:** frontmatter keys and discovery semantics are tied to
  the OMP version; pin and re-verify against the OMP tag at implementation
  time.

## 7. TEA source-lock status (exact)

- The working tree's `skills-lock.json` (version 2) **contains** a pinned
  `bmad-tea` entry: source `bmad-code-org/bmad-method-test-architecture-enterprise`,
  commit `c54253c304c812c7e6ac8a313378a526b019c73d`,
  `skillPath` `skills/bmad-tea/SKILL.md`, with a recorded
  `computedHash` (`skills-lock.json:214-219`). Companion TEA skills
  (`bmad-tea-automate`, `bmad-tea-evaluate`, …) are pinned to the same commit.
  **Important:** this `skills-lock.json` entry is **gitignored/untracked**
  working-tree state; it is **not** reproducible from a clean checkout of this
  source and does not exist in tracked profile source. Clean-source
  reproducibility is therefore not yet established.
- The tracked file
  `agent/extensions/bmad-manager/domain/module-source.ts` **now pins** the
  official TEA repository source selector to the exact tag `v4.10.3` and
  commit `c54253c304c812c7e6ac8a313378a526b019c73d`; manager staging consumes
  that `pinnedRef`. A focused manager test asserting the pin passed per QA.
  However, whether a clean source install from tracked profile source
  actually produces the locked TEA entries has **not** been verified — a
  clean fresh TEA runtime module install from the tracked pin remains
  unverified, and the local `omp-profile install --config-merge` updated only
  the profile package itself (status healthy/up to date at 4.5.0). The OMP
  discovery/selection/rules test execution that was previously blocked is no
  longer so: QA's final focused suite passed 58/0 across seven test files
  after switching to direct pinned OMP 19.8.6 source imports and a
  deterministic `getAgentDir`/`setAgentDir` setup.
- The active profile's `.bmad-skills-manifest.json` **does** list TEA/Murat at
  **v4.10.3**, alongside method/toolsmith/founder **v7.2.0** and creative
  **v7.2.1**. All of these runtime modules are installed in the active profile.

So the OMP persona skill `bmad-tea` lock entry **exists**, but only in the
working tree: the approved requirement that TEA be reproducible from source is
**not yet satisfied** — a clean install from tracked source has not been shown
to lock the skill at the pinned upstream commit and hash. The §6 fail-open gap
remains open for the *skill entry itself*, and every runtime-module piece of
the full official TEA module installer is likewise unverified against tracked
source. Clean-source install and lock verification remain an
implementation/QA concern, not a claim of this document.

## 8. Design decisions (resolved by the user, 2026-12-21)

1. **Namespaced wrappers (§4)** — approved; built-in replacement rejected.
2. **All seven personas (§5)** — approved; the §4 mapping is the scope.
3. **BMAD main dispatch** — BMAD main dispatches through `task.agent` using
   profile BMAD guidance (RULES dispatch text plus the wrapper definitions),
   keeping workflow and approval gates; OMP built-ins remain available.
4. **TEA source reproducibility (§7)** — `bmad-tea` must be reproducible from
   source; this requirement stands but is **not yet satisfied**: the TEA
   selector is now pinned in tracked source
   (`agent/extensions/bmad-manager/domain/module-source.ts`, tag `v4.10.3`,
   commit `c54253c304c812c7e6ac8a313378a526b019c73d`), and the focused pin
   manager test passed per QA — but clean-source reproducibility is still
   unverified: the local generated `skills-lock.json` remains
   gitignored/untracked and is not the source of truth, and a clean fresh TEA
   runtime module install from the tracked pin has not been verified (the
   local `omp-profile install --config-merge` updated only the profile
   package itself; status is healthy/up to date at 4.5.0). The remaining
   harness tests (discovery/selection/rules) are no longer blocked: QA's
   final focused suite passed 58/0 across seven test files after switching to
   direct pinned OMP 19.8.6 source imports and a deterministic
   `getAgentDir`/`setAgentDir` setup. What the tracked pin would **not**
   establish even once verified is reproducibility of every runtime-module
   piece of the full official TEA module installer.
5. **Wrapper location** — wrapper definitions live in the package
   `agent/agents/` directory, so they are packaged and versioned with the
   profile.

## 9. Recommended acceptance/runtime tests (for the implementation task)

1. Each `bmad-*` agent resolves via `task.agent` and, when invoked, has its
   persona skill content actually loaded (proves `autoloadSkills` matched —
   the fail-closed check for §6).
2. Built-in OMP agents remain unchanged and reachable (no shadowing).
3. BMAD main dispatch routes a sample task to the correct persona wrapper.
4. TEA/QA wrapper passes test 1 against the `bmad-tea` source pin (now
   pinned in tracked `module-source.ts`; the focused pin manager test passed
   per QA). Wrapper-level persona-load verification and clean-source
   reproducibility stay pending: a clean fresh TEA runtime module install
   from the tracked pin has not been verified, and the local
   `omp-profile install --config-merge` updated only the profile package
   itself (status healthy/up to date at 4.5.0). OMP discovery/selection/rules
   test execution is complete: QA's final focused suite passed 58/0 across
   seven test files after switching to direct pinned OMP 19.8.6 source
   imports and a deterministic `getAgentDir`/`setAgentDir` setup.
5. Upgrade check: re-run 1–3 against the targeted OMP version tag.

## 10. Explicit scope note

This document and the `docs/PROJECT-CONTEXT.md` link were the complete output
of the recording task. It records direction and the now-approved design; the
2026-12-21 decisions in §8 supersede the "pending" framing of earlier drafts.
It asserts **no acceptance completion**: the focused-test and install
evidence recorded in §7 and §9 is partial, and whether wrappers, dispatch,
and fail-closed persona loading actually exist and pass the all-seven
acceptance scope must still be evidenced by the separate Engineering/QA
implementation task (acceptance tests in §9). No install, commit, push, or
PR action is authorized or performed by this document.
