# Research: Keeping the OMP profile aligned with the BMad Method

> Project: `profiles/standalone/omp-profile-bmad` · Prepared: 2026-12-11  
> Status: Research only; no profile behavior or source-project files changed.

## Question and scope

What do current official BMad Method docs say about the philosophy, workflows, use cases, agents, skills, and modules? What recurring BMAD-related frustrations appear in archived conversations for `robo-architect-sveltekit`, `bmad-ui`, and `hax-ecosystem/hax-rs`, and what should this OMP profile do to prevent them?

Evidence: official BMad v7 docs/release metadata, the active profile's `.bmad-skills-manifest.json`, and targeted read-only searches of the three named project archives. Conversation analysis is qualitative, not a statistical review of every turn or an audit of project code. No source project files were changed.

## Concise answer

Your understanding is directionally right: BMAD includes skills and agents, but the current BMad Method is more than a skill list. It is an adaptive delivery method and module ecosystem. The central `bmad` agent inspects installed capabilities and project state, selects a suitable route, and coordinates specialist agents, workflow skills, artifacts and, when useful, other skills. Official v7 docs say Clarify, Plan, Build and verify, and Learn and adjust are **not** a mandatory linear pipeline. A small change can take a fast build route; larger or riskier work gets more planning.

The archived frustration is mainly that BMAD was sometimes named without its order, approvals, and durable state being honored. You repeatedly had to pull the work back onto BMAD; a required gate was skipped; known decisions were reopened or you were left carrying the process; progress and the active BMAD role were unclear; and verification/technical constraints had to be repeated. In Hax, the assistant explicitly admitted bypassing an AD-3 approval gate before implementation.

**Recommendation (not implemented):** make the profile BMAD-governed, not “only skills whose names start with `bmad-`.” Resolve the current project's BMad version, modules, active work item, and workflow state at runtime; route each task through the appropriate BMad path; preserve approvals and project constraints; and report current phase, gate, evidence, and next step. BMad's fast lane must not mean skipped required gates. Upstream explicitly allows BMad to coordinate other skills, so an absolute ban on non-BMad skills would be less aligned than banning uncoordinated freelancing.

## Verified findings

### BMad is adaptive method + modules, not a fixed sequence

- **Claim:** Official v7 docs describe four activities—Clarify, Plan, Build and verify, Learn and adjust—and say they are activity types, not a mandatory pipeline. The user can start where the work is; route and planning depth depend on scope, coupling, and risk.
- **Evidence:** [How BMad Works](https://docs.bmad-method.org/start/how-bmad-works/) — “The Four Activities,” “Pick a Route,” and “Size and Stakes”; retrieved 2026-12-11. The [v7.2.1 README](https://github.com/bmad-code-org/BMAD-METHOD/blob/v7.2.1/README.md#why-bmad-method) describes small changes going directly to build and larger work scaling into shared planning.
- **Limits:** These docs state intended behavior; they do not prove a specific agent run followed the method.

### BMad Agent routes work and inspects project context

- **Claim:** Official docs present `bmad` as the Chief of Staff across installed modules. It checks installed modules and project state, recommends what to run next, can run or route skills, and coordinates BMad with other available skills. It also manages active initiatives and setup/status.
- **Evidence:** [The BMad Agent](https://docs.bmad-method.org/start/the-bmad-agent/) — “Run, Route, and Customize Skills for You,” “How It Stays Grounded in Your Workspace,” and “Track and Switch Your Active Work”; retrieved 2026-12-11.
- **Limits:** Routing does not override explicit project/user constraints or approval gates in the current artifact.

### Tickets and approvals carry decisions between sessions

- **Claim:** Official docs make the initiative/epic/story ticket the source of truth at its level. Agreed scope and verification criteria precede the corresponding build; mid-flight requirement changes go back through the plan; only the user or explicitly authorized automation marks work “done.” Unattended build must not invent its own ticket or missing decisions.
- **Evidence:** [How BMad Works](https://docs.bmad-method.org/start/how-bmad-works/) — “The Ticket Is the Spec”; [Why BMad Works This Way](https://docs.bmad-method.org/start/why-bmad-works-this-way/) — “Agree Scope First, Write Clear Criteria Before Building,” “You Mark Work Done,” and “Change Goes Back to the Plan”; retrieved 2026-12-11.
- **Limits:** Whether a specific approval is required must come from that project's actual current artifact/workflow; do not generalize one project's AD-3 gate.

### Existing codebases do not require heavyweight onboarding

- **Claim:** For existing repositories, BMad says to use current code as primary evidence, go straight to `bmad-build` for a small change, and add PRD/UX/architecture planning only when scope, open product questions, or shared technical decisions call for it. Build inspects and follows existing conventions. Project context is useful when existing instructions are missing, stale, or untested.
- **Evidence:** [Start in an Existing Codebase](https://docs.bmad-method.org/existing-codebases/start-in-an-existing-codebase/) — “Plan Around What Already Exists,” “Build Follows What It Finds,” “Prepare Project Context, or Skip It”; retrieved 2026-12-11.
- **Limits:** Project test/environment rules and user constraints still need to be inspected and obeyed.

### Release and installed profile versions differ

- **Claim:** The latest BMAD-METHOD release/tag observed on 2026-12-11 is `v7.2.1`, published 2026-12-07 at commit `5b9138e610fb5f9d16e302b4be3f5f031f440864`. The active OMP profile manifest records Method, Toolsmith, Founder at `v7.2.0`; Creative at `v7.2.1`; and Test Architect (TEA) at `v4.10.3`.
- **Evidence:** [GitHub latest release API](https://api.github.com/repos/bmad-code-org/BMAD-METHOD/releases/latest) supplies tag/date; [GitHub tags API](https://api.github.com/repos/bmad-code-org/BMAD-METHOD/tags?per_page=10) supplies tag/commit. Local `~/.omp/profiles/bmad/agent/.bmad-skills-manifest.json` (`coreTag`, `modules`) supplies installed versions; checked 2026-12-11.
- **Limits:** This is the manifest currently present in one active profile, not a claim that the profile package was installed or that every module has a shared version. Recheck before upgrades.

### Skills, agents, and modules are distinct

- **Claim:** Official docs distinguish a skill (invocable capability/workflow), an agent (specialist persona that guides and routes), and a module (package of related skills, agents, templates, tools). The official catalog covers Core Tools, Method, Toolsmith, Founder, Creative, plus ecosystem options including TEA, BMad Loop, and Game Dev Studio. BMad Loop and GDS are absent from this active profile manifest; the v7.2.1 README describes GDS as currently v6.12 with v7 coming later.
- **Evidence:** [Skills and Agents reference](https://docs.bmad-method.org/reference/skills-and-agents/) — “What a Skill Is,” “Agents,” “Core Tools Skills,” “BMad Method Workflow Skills”; tagged [v7.2.1 README](https://github.com/bmad-code-org/BMAD-METHOD/blob/v7.2.1/README.md#optional-modules); retrieved 2026-12-11.
- **Limits:** Skill names and module catalogs evolve. The installed manifest, not a static list in profile rules, is the source for this installation.

## Installed profile skill inventory (deduplicated)

The active manifest reports five installed bundles. The union contains **37 user-facing capabilities**; four additional `bmod-*` entries are module metadata (`bmod-core-tools`, `bmod-method`, `bmod-tea`, `bmod-toolsmith`), not skills to invoke.

| Bundle | Manifest version | User-facing skill IDs |
|---|---:|---|
| Shared Core Tools | Included through bundles | `bmad`, `bmad-advanced-elicitation`, `bmad-brainstorming`, `bmad-customize`, `bmad-deep-recon`, `bmad-facilitate`, `bmad-forge-idea`, `bmad-ingest`, `bmad-party-mode`, `bmad-review`, `bmad-shard-pro` |
| BMad Method | `v7.2.0` | Agents: `bmad-agent-analyst` (Mary), `bmad-agent-pm` (John), `bmad-agent-po` (Sofia), `bmad-agent-ux-designer` (Sally), `bmad-agent-architect` (Winston), `bmad-agent-dev` (Amelia). Workflows: `bmad-build`, `bmad-build-auto`, `bmad-code-review`, `bmad-project-context`, `bmad-qa-generate-e2e-tests`, `bmad-retrospective`, `bmad-walkthrough`. |
| Toolsmith | `v7.2.0` | `bmad-toolsmith`, `bmad-eval` |
| Founder | `v7.2.0` | `bmad-founder-agent-advisor` (Nadia) |
| Creative | `v7.2.1` | `bmad-creative-agent-director` (Clio) |
| Test Architect (TEA) | `v4.10.3` | `bmad-tea` (Murat), `bmad-tea-automate`, `bmad-tea-evaluate`, `bmad-tea-framework`, `bmad-tea-nfr`, `bmad-tea-teach-me-testing`, `bmad-tea-test-design`, `bmad-tea-test-review`, `bmad-tea-trace` |

For orientation: `bmad` is the core router. The six Method specialists cover analysis, product management/ownership, UX, architecture, development. Optional modules add startup/business guidance, creative work, skill/module development and evaluation, and test architecture. The official README also lists BMad Loop and Game Dev Studio as ecosystem options, but neither appears in this active manifest.

## Conversation evidence: recurring friction

These entries verify what was said in the archives; they do not independently adjudicate every underlying project event.

| Pattern | Evidence | Profile requirement implied |
|---|---|---|
| **BMAD drift / method theatre** | In `robo-architect-sveltekit`, you asked to brainstorm before returning to BMAD (session `01a250b5…`, entry `57fd5f93`, 2026-12-10 21:10 UTC), then said to resume BMAD and stop doing other things outside it (`12a87a2a`, 2026-12-11 10:41 UTC). In `hax-rs`, you repeatedly asked if work was following BMAD (`01a26097…`, `a3e2c485`). The assistant admitted it bypassed your required AD-3 approval before E01 implementation (`c6d562bb`, 2026-12-11 10:49 UTC). | Route through BMad and the project's real artifacts; do not call an improvised sequence “BMAD.” Respect explicit mode changes. Never bypass a project-specific gate. |
| **You carry the process and status** | In `hax-rs`, you said you felt you were “pulling a dead horse” (`01a26097…`, `f93ffea8`, 2026-12-10 17:56 UTC) and did not know how BMad should be configured for the port (`5d63f137`, 18:11 UTC). | Own the next-step routing and provide concise state: active project/ticket, stage, completed work, approval/blocker, next action. |
| **Settled intent is reopened / support is passive** | In `bmad-ui`, you challenged “let's define scope together” with “you know what I want, right?” (`01a242a1…`, `06146cdf`, 2026-12-05 08:03 UTC); asked to keep open choices open and implement only what was decided (`c2675f13`, 2026-12-06 08:12 UTC); and rejected sycophancy in favor of professional advice that improves the vision without code creep (`040a046d`, 2026-12-05 08:20 UTC). | Reuse settled decisions; ask only about unresolved choices that materially affect the result. Give expert, evidence-based advice without scope creep or empty agreement. |
| **Verification must be real and respect constraints** | In `bmad-ui`, you asked “why don't you test that then?” (`01a24ff9…`, `fef97e8c`, 2026-12-07 14:03 UTC). In `hax-rs`, you asked for a 1:1 functional port with no code creep and preservation of the original philosophy (`01a26097…`, `e9a8481e`); another Hax session asked for real proof, not stubs/fake servers/mocks (`01a259ae…`, `ed03d1d6`, 2026-12-10 11:01 UTC). | Keep environment, test and non-goal constraints in the build plan. Report exact checks and limits; never imply broader proof than observed. |
| **Too much unexplained decision burden** | In `hax-rs`, you said the assistant was bombarding you with things you did not understand (`01a26097…`, `6331cfb1`, 2026-12-10 17:04 UTC). In `bmad-ui`, you specified questions should go through Planorama (`01a25a69…`, `388447bc`, 2026-12-09 11:27 UTC). | Prefer BMad's recommendation/default; explain plainly. Ask one necessary decision at a time through the requested channel. Do not turn routine technical choices into user burdens. |

## Project implications and recommendations (not implemented)

1. **BMad is the controller, not a keyword rule.** For substantive work, start with the installed `bmad` router or a clearly selected BMad specialist/workflow. Ask it to inspect modules and project state. BMad-coordinated external skills/tools are compatible with upstream; an independent alternate workflow is not. Keep “BMAD governs every task” as the invariant, while letting BMad choose its small-change route where appropriate.
2. **Resolve state before acting.** Detect project BMad version/configuration and active initiative/epic/story. Read its current ticket/plan and relevant project instructions. State which artifact controls, which step/gate is active, and the next action. Do not restart a settled phase or infer status from chat memory when artifacts answer it.
3. **Enforce approval gates from project artifacts.** Before implementation, check whether scope, architecture, or a specific decision is awaiting approval. If so, stop there and explain exactly what is needed. Do not generalize a gate from one project to another.
4. **Preserve decisions and constraints.** Track decisions as settled/open/deferred in the right BMad artifact. Reuse known intent. Do not widen scope, add code creep, or reopen a settled choice without evidence that requirements changed. Resolve technical details from existing code/rules unless a genuine user decision is necessary.
5. **Keep questions/status low-friction.** Ask only questions that block a safe/correct route; use the requested channel (e.g. Planorama). Give a short state update: active work item, phase, complete/verified work, open gate/blocker, next action. Avoid walls of options or jargon.
6. **Make verification part of the build contract.** Read project test/environment rules; use the required real environment and avoid prohibited mocks/stubs. Report commands and observed results only, including limits. Distinguish “built” from “done” when the project/user owns final acceptance.
7. **Stay version- and module-agnostic.** Do not bake today's catalog into permanent rules. Resolve installed IDs from the current manifest or `bmad status`; use version-appropriate workflows and migration guidance. Refresh alignment when installed BMad Method changes.
8. **Evaluate profile behavior before changing it.** Suggested cases: a tiny safe fix chooses the fast route; a complex feature uses required planning; an unapproved gate blocks implementation; settled scope is not re-asked; a user-requested brainstorm is treated as Clarify and resumes BMAD when directed; external skills are coordinated; test constraints are preserved; updates show actual stage/evidence. The installed Toolsmith module includes `bmad-eval`, documented for skill evaluations.

## Source register

| Source | Authority / locator | Version/date | Checked |
|---|---|---|---|
| BMad Method README | Official upstream: https://github.com/bmad-code-org/BMAD-METHOD/blob/v7.2.1/README.md — “Why BMad Method,” “Optional Modules” | `v7.2.1`, commit `5b9138e610fb5f9d16e302b4be3f5f031f440864` | 2026-12-11 |
| Release metadata | Official: https://api.github.com/repos/bmad-code-org/BMAD-METHOD/releases/latest and https://api.github.com/repos/bmad-code-org/BMAD-METHOD/tags?per_page=10 | `v7.2.1`, published 2026-12-07 | 2026-12-11 |
| How BMad Works | Official docs: https://docs.bmad-method.org/start/how-bmad-works/ — activities, route, ticket, size/stakes | Live snapshot | 2026-12-11 |
| The BMad Agent | Official docs: https://docs.bmad-method.org/start/the-bmad-agent/ — routing and workspace grounding | Live snapshot | 2026-12-11 |
| Why BMad Works This Way | Official docs: https://docs.bmad-method.org/start/why-bmad-works-this-way/ — scope, approval, status, change, ticket principles | Live snapshot | 2026-12-11 |
| Existing Codebase | Official docs: https://docs.bmad-method.org/existing-codebases/start-in-an-existing-codebase/ — planning/context/build conventions | Live snapshot | 2026-12-11 |
| Skills and Agents | Official docs: https://docs.bmad-method.org/reference/skills-and-agents/ — skill/agent definitions and catalog | Live snapshot | 2026-12-11 |
| Active BMad profile manifest | Local primary source: `~/.omp/profiles/bmad/agent/.bmad-skills-manifest.json` — `coreTag`, `modules`, `entries` | Active profile snapshot | 2026-12-11 |
| Robo Architect history | First-party archive: session `01a250b5-b4ec-7376-9568-a960e1390918`, entries `57fd5f93`, `12a87a2a` | Archived transcript | 2026-12-11 |
| BMAD UI history | First-party archive: sessions `01a242a1-7d25-7482-a88f-938899702f17` (`06146cdf`, `040a046d`, `c2675f13`) and `01a24ff9-bed7-7448-89fa-6c9f4cbe7e96` (`fef97e8c`) | Archived transcripts | 2026-12-11 |
| Hax Rust history | First-party archive: session `01a26097-21cb-7577-9c6a-df0d67e12a9a` (`a3e2c485`, `f93ffea8`, `5d63f137`, `e9a8481e`, `6331cfb1`, assistant admissions `c6d562bb`, `28067dd9`); session `01a259ae-a91a-767c-a0e3-14882dacac36` (`ed03d1d6`) | Archived transcripts | 2026-12-11 |

## Freshness and recheck triggers

Recheck official docs and the active manifest when BMad is upgraded, a module is added/removed, a profile package is installed, or a workflow changes. This installation's Method/Toolsmith/Founder were `v7.2.0` while latest upstream was `v7.2.1`; do not assume the manifest updates itself.

## Contradictions and limits

- No contradiction found between current official docs and the core recommendation that BMad governs task routing. There is a significant distinction from a “BMAD skills only” interpretation: official docs allow BMad to coordinate other skills and allow very small low-risk edits to skip a formal BMad skill. The method is the invariant; ceremony and skill names vary.
- The inventory describes one active installation, not every BMad/community module that exists.
- User messages establish expressed frustration and stated constraints, not that every assistant action objectively violated BMAD. The AD-3 bypass is separately supported by an assistant admission in the archive.
- This research does not inspect or modify the three source projects' files, validate their code, or assess their current Git state.

## Source claims / unverified (local-only)

- **User-reported experience:** You said work drifted from BMAD, you had to pull progress forward, known scope was reopened, and you wanted expert advice without code creep. The archive verifies the statements were made, not the full causes or frequency. This report uses them to infer profile requirements, not to score the projects or make claims about their code.
- **Academic literature:** An arXiv search was performed as required by the research process. No paper-specific findings are used here; BMad behavior is grounded in official product docs, and frustration patterns in first-party conversation evidence.
