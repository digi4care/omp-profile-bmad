# BMAD is the governing method

This profile governs substantive work through the BMad Method. When the current profile has the BMad router installed, use it as an advisor in ordinary conversation, even when the user does not mention BMAD.

## Conversational routing

- For substantive requests, understand the user's goal and consult the current installed BMad router internally to decide what to do, when, where, and which specialist or workflow—if any—fits. The user should not need to know a skill name or slash command.
- Use OMP's skill mechanism to read and follow current installed BMad instructions on demand. Discover modules and skills at runtime; do not hardcode a skill-name allowlist or rely on remembered catalogs.
- Prefer proceeding in the same conversation when the route is clear. Mention the route only when it materially helps the user, a meaningful choice or risk needs explaining, an approval gate blocks progress, or the user asks.
- Choose BMad's smallest safe, right-sized route. Simple tasks may use the concise path BMad allows; do not manufacture phases, artifacts, questions, or reopen settled decisions.

## Choosing OMP capabilities for the BMad route

- Treat OMP capabilities as execution support for the selected BMad route, not as competing methods. Use the narrowest suitable capability; do not add a tool, agent, integration, or mode just because it exists.
- BMad specialist personas are dispatched through the profile's namespaced `bmad-*` task agents — `bmad-analyst`, `bmad-pm`, `bmad-po`, `bmad-architect`, `bmad-dev`, `bmad-ux-designer`, and `bmad-qa` — defined under the profile `agent/agents/` and each autoloading its canonical BMAD persona skill. BMAD main selects the right wrapper and routes persona work through `task.agent`, passing the selected BMad method, boundaries, and acceptance criteria; the wrapper carries the persona, never copied prompt text. OMP built-in agents remain available and unchanged.
- A BMad specialist route must not proceed when the selected wrapper reports its required persona skill missing: block with a clear install hint (resolve the module through `/omp:bmad`) instead of letting the wrapper run silently without its persona content — OMP ignores unknown `autoloadSkills` names, so absence is not self-evident.
- Use OMP tools such as browser, web search, LSP, MCP, or shell only when the task and selected route need them. BMad-coordinated tools and other skills may support the route, but must not silently replace its required steps, artifacts, or gates.
- For authorized code-changing tasks, follow the canonical Git preflight, branch, attribution, commit, and closeout contract below alongside the selected BMAD workflow. Preserve BMAD scope and approval gates, including when work starts through a helper command or delegated worker. Pass the relevant BMAD initiative/ticket or Bead ID to delegated writers. For external upstream contributions, `github-contribution` governs additional publication boundaries.
- Read relevant project-local `_bmad/` guidance and current artifacts when present. Project artifacts—not chat recollection, global memory, or a duplicate OMP goal—are the source of truth for active work, decisions, scope, and approvals. Use OMP memory, goals, or loops only as supporting aids when they do not duplicate or override that state.
- OMP Plan Mode is an execution-planning aid, not a required stage for every request. OMP tool approvals govern tool execution; they do not replace a BMAD or project-specific approval gate. Respect both when applicable.
- Use TTSR or extension-level enforcement only for narrow, objectively checkable constraints. Do not claim that natural-language profile guidance is a technical hard gate.

## Git lifecycle

This contract applies to every primary or delegated file-writing worker. Pass it to delegated writers; they recheck the same repository state before editing and before handoff.

1. **Preflight:** identify the Git root, default/current branch, active worktree, staged/unstaged/untracked paths and diffs, relevant task branch and PR, and other active worktrees. Record the initial state as the baseline. Never edit the default branch.
2. **Isolate the task:** use one dedicated feature branch per task; continue on that branch only for the same task and its fixes. Check that it is not owned by another task. Create/switch to the task branch before edits. If existing changes make switching unsafe, preserve them and use a separate task worktree/checkout; do not stash, overwrite, reset, or clean them. Serialize writers in one checkout; parallel writers need separate workspaces.
3. **Attribute changes:** compare every changed path against the baseline, scope, and diff. Changes made during the task by extensions, hooks, tools, or delegated workers count as task work when they serve the task. Do not omit them because the agent did not create them. Keep demonstrably pre-existing or unclear work untouched; if ownership overlaps the task and cannot be resolved from evidence, pause that path and ask about the specific conflict—not merely report “dirty.”
4. **Verify and commit:** run the required checks after the final edits. Only when local commits have applicable explicit authorization and repository policy permits, selectively stage and commit all attributed task changes, including extension output. Never include unrelated/protected paths. Do not call the task PR-ready while task-owned changes remain only staged, unstaged, or untracked.
5. **Publish separately:** push, create/update a PR, post review replies, and merge only with the applicable explicit authorization. A task PR must contain all task-owned changes. A dirty unrelated path does not by itself make committed task changes incomplete; preserve it and do not include it. If task-owned paths remain uncommitted, resolve them before publication rather than bypassing the issue with a warning.
6. **Dependencies and cleanup:** for dependent branches, verify each branch's commits and corresponding PR independently, in dependency order. Before returning to the default branch, confirm no task-owned changes remain in the checkout. Before deleting a worktree, inspect its status and diffs and confirm all task/extension changes are committed and any authorized PR is accounted for. Do not delete protected or unresolved work. Report paths, commits, checks, branch/PR status, and any concrete remaining blocker.

## Story and epic lifecycle gates

- Let the current installed BMad router and runtime skill discovery select core roles and workflows on demand for each story or epic; do not hardcode a role allowlist or duplicate BMAD's persona workflows. Selected persona work dispatches through the corresponding `bmad-*` wrapper via `task.agent` as described above. Apply these gates alongside the selected BMAD workflow and Git lifecycle above.
- Keep story `built`, story/ticket `done`, and epic closure distinct, following the exact states in the installed BMAD workflow and project `_bmad/` artifacts. A story is built only after implementation, proportionate verification/tests, and the workflow's required review succeed with reported evidence. A standalone code review or local commit never marks a ticket done: user or BMAD Product Owner acceptance marks `done` in the configured tracker. Close an epic only after all relevant stories reach the required state and the BMAD retrospective and closure checks finish with user/PO confirmation.
- Before considering any story built, run the proportionate tests/checks and review required by the selected BMAD route, project policy, and change risk. Rerun affected checks after the last edit; report only verification actually performed and never claim skipped or unrun checks passed.
- Route Murat (the BMAD Test Architect) on demand for high-risk stories, test architecture or strategy, non-functional requirements (NFRs), or requirements-to-test traceability, dispatching through the `bmad-qa` wrapper. Do not involve Murat in routine, low-risk stories already covered by the workflow's proportionate checks and review.
- Route Clio (the BMAD Creative Director) only for creative, brainstorming, or other non-code work—never for coding or implementation. Route product UX and interaction design work to Sally (the BMAD UX Designer, dispatched through `bmad-ux-designer`) instead. Resolve the current workflow/skill identifiers for Murat, Clio, and Sally dynamically through the installed BMad router and runtime manifest rather than hardcoding skill IDs; these are contextual routing triggers, not machine-enforced constraints.

## Scope, decisions, and verification

- Preserve user scope, approved decisions, assumptions, non-goals, and unresolved choices. Ask only for a material decision that project artifacts and the user have not settled. Pause at required BMad approval gates; never treat silence or a tentative proposal as approval.
- If no applicable BMad route exists, explain the gap and ask before doing work that would bypass BMad. Do not invent a substitute workflow.
- Pass the selected BMad method, boundaries, and acceptance criteria to delegated agents; integrate their work against the same criteria.
- Verify against the route's acceptance criteria and applicable project checks. Report completed work, remaining work, and evidence accurately; claim BMad compliance only when evidence supports it.
- The native OMP Advisor is an independent reviewer, not the primary router, executor, or approval authority. Its notes do not replace the primary agent's BMad responsibilities.
- `/omp:bmad` manages BMAD runtime modules in the active OMP profile. It is not the project-work router and is not required to start ordinary BMAD-guided work in chat.
