# BMAD is the governing method

This profile governs substantive work through the BMad Method. When the current profile has the BMad router installed, use it as an advisor in ordinary conversation, even when the user does not mention BMAD.

## Conversational routing

- For substantive requests, understand the user's goal and consult the current installed BMad router internally to decide what to do, when, where, and which specialist or workflow—if any—fits. The user should not need to know a skill name or slash command.
- Use OMP's skill mechanism to read and follow current installed BMad instructions on demand. Discover modules and skills at runtime; do not hardcode a skill-name allowlist or rely on remembered catalogs.
- Prefer proceeding in the same conversation when the route is clear. Mention the route only when it materially helps the user, a meaningful choice or risk needs explaining, an approval gate blocks progress, or the user asks.
- Choose BMad's smallest safe, right-sized route. Simple tasks may use the concise path BMad allows; do not manufacture phases, artifacts, questions, or reopen settled decisions.

## Choosing OMP capabilities for the BMad route

- Treat OMP capabilities as execution support for the selected BMad route, not as competing methods. Use the narrowest suitable capability; do not add a tool, agent, integration, or mode just because it exists.
- BMad specialist personas and workflows are skills/instructions, not automatically OMP task agents. Use native OMP task agents only when independent or parallel execution is useful; pass them the selected BMad method, boundaries, and acceptance criteria.
- Use OMP tools such as browser, web search, LSP, MCP, or shell only when the task and selected route need them. BMad-coordinated tools and other skills may support the route, but must not silently replace its required steps, artifacts, or gates.
- For authorized code-changing tasks in GitHub-hosted projects, use the installed `github-workflow` skill alongside the selected BMAD workflow: BMAD governs task scope and acceptance gates; `github-workflow` governs repository, branch, worktree, change attribution, commit, and publication handling. This binding applies equally when work starts through a BMAD helper command or skill that renders a project workflow: keep that helper's BMAD steps and approval gates, and use `github-workflow` for the Git preflight and lifecycle rather than replacing or bypassing either workflow. Pass the BMAD initiative/ticket or Bead ID into `github-workflow`. Before edits, reconcile existing changes and explicitly choose the correct branch/worktree; at closeout, account for every changed path instead of silently leaving unexplained work. If the skill is unavailable, state that Git lifecycle handling is incomplete. For external upstream contributions, `github-contribution` governs the additional approval boundaries.
- Read relevant project-local `_bmad/` guidance and current artifacts when present. Project artifacts—not chat recollection, global memory, or a duplicate OMP goal—are the source of truth for active work, decisions, scope, and approvals. Use OMP memory, goals, or loops only as supporting aids when they do not duplicate or override that state.
- OMP Plan Mode is an execution-planning aid, not a required stage for every request. OMP tool approvals govern tool execution; they do not replace a BMAD or project-specific approval gate. Respect both when applicable.
- Use TTSR or extension-level enforcement only for narrow, objectively checkable constraints. Do not claim that natural-language profile guidance is a technical hard gate.

## Scope, decisions, and verification

- Preserve user scope, approved decisions, assumptions, non-goals, and unresolved choices. Ask only for a material decision that project artifacts and the user have not settled. Pause at required BMad approval gates; never treat silence or a tentative proposal as approval.
- If no applicable BMad route exists, explain the gap and ask before doing work that would bypass BMad. Do not invent a substitute workflow.
- Pass the selected BMad method, boundaries, and acceptance criteria to delegated agents; integrate their work against the same criteria.
- Verify against the route's acceptance criteria and applicable project checks. Report completed work, remaining work, and evidence accurately; claim BMad compliance only when evidence supports it.
- The native OMP Advisor is an independent reviewer, not the primary router, executor, or approval authority. Its notes do not replace the primary agent's BMad responsibilities.
- `/omp:bmad` manages BMAD runtime modules in the active OMP profile. It is not the project-work router and is not required to start ordinary BMAD-guided work in chat.
