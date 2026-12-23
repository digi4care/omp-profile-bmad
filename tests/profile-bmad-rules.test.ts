import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const sourceRules = new URL("../agent/RULES.md", import.meta.url)

test("the BMAD profile rule is injected as sticky guidance in a named OMP profile", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-profile-rules-"))
  try {
    const home = path.join(root, "home")
    const profile = "bmad-rule-test"
    const agentDir = path.join(home, ".omp", "profiles", profile, "agent")
    const cwd = path.join(root, "workspace")
    await mkdir(agentDir, { recursive: true })
    await mkdir(cwd, { recursive: true })
    await Bun.write(path.join(agentDir, "RULES.md"), await Bun.file(sourceRules).text())

    const env = { ...process.env, HOME: home, OMP_PROFILE: profile }
    delete env.PI_PROFILE
    delete env.PI_CODING_AGENT_DIR
    env.XDG_CONFIG_HOME = path.join(home, ".config")
    const result = spawnSync("omp", ["render-system", "--no-project", "--no-skills"], {
      cwd,
      env,
      encoding: "utf8",
    })

    if (result.error) throw result.error
    expect(result.status).toBe(0)
    expect(result.stdout).toContain("use it as an advisor in ordinary conversation")
    expect(result.stdout).toContain("consult the current installed BMad router internally")
    expect(result.stdout).toContain("The user should not need to know a skill name or slash command")
    expect(result.stdout).toContain("Mention the route only when it materially helps the user")
    expect(result.stdout).toContain("Pause at required BMad approval gates; never treat silence or a tentative proposal as approval")
    expect(result.stdout).toContain("BMad specialist personas are dispatched through the profile's namespaced `bmad-*` task agents")
    expect(result.stdout).toContain("OMP built-in agents remain available and unchanged")
    expect(result.stdout).toContain("OMP tool approvals govern tool execution; they do not replace a BMAD or project-specific approval gate")
    expect(result.stdout).toContain("`/omp:bmad` manages BMAD runtime modules")
    expect(result.stdout).toContain("not the project-work router and is not required")
    expect(result.stdout).toContain("This binding applies equally when work starts through a BMAD helper command or skill")
    expect(result.stdout).toContain("canonical Git preflight and closeout contract for every primary or delegated OMP/BMAD worker that writes or edits files")
    expect(result.stdout).toContain("Before edits, and again before commit or final handoff, run a read-only Git check covering:")
    expect(result.stdout).toContain("the repository root and status")
    expect(result.stdout).toContain("the current branch versus the default branch")
    expect(result.stdout).toContain("the active worktree")
    expect(result.stdout).toContain("staged, unstaged, and untracked changes")
    expect(result.stdout).toContain("any relevant open PR for the branch")
    expect(result.stdout).toContain("wait for its verdict before proceeding")
    expect(result.stdout).toContain("Never edit the default branch (such as `main`)")
    expect(result.stdout).toContain("pause edits and invoke a synchronous, read-only OMP task agent (the Git Steward) before editing or committing")
    expect(result.stdout).toContain("returns one verdict—`proceed`, `isolate`, or `stop`")
    expect(result.stdout).toContain("must never mutate Git state")
    expect(result.stdout).toContain("At closeout, report status plainly and concisely: list the exact task-owned file paths")
    expect(result.stdout).toContain("unrelated or unknown dirty/untracked paths left untouched")
    expect(result.stdout).toContain("### Task branches, worktrees, and single-writer policy")
    expect(result.stdout).toContain("blocking overlapping supported PR operations against the same repository within the current OMP session/process only")
    expect(result.stdout).toContain("tool_execution_end")
    expect(result.stdout).toContain("Clean worktree required for `pr_create`/`pr_push`")
    expect(result.stdout).toContain("There is no `proceed` override for this cleanliness requirement")
    expect(result.stdout).toContain("never auto-stages, commits, discards, resets, cleans, restores, or deletes")
    expect(result.stdout).toContain("Required post-block cleanup path (dirty `pr_create`/`pr_push`)")
    expect(result.stdout).toContain("Do not stop at a generic \"worktree is dirty\" warning")
    expect(result.stdout).toContain("list the exact task-owned paths separately from unrelated or unknown paths")
    expect(result.stdout).toContain("Recommend exactly one safe cleanup route")
    expect(result.stdout).toContain("name the precise missing authorization it requires")
    expect(result.stdout).toContain("Unrelated or unknown paths are never staged, committed, reset, cleaned, restored, or discarded")
    expect(result.stdout).toContain("If no safe authorized route can make the target PR worktree clean, do not create or push the PR")
    expect(result.stdout).toContain("Default and ambiguous state blocking")
    expect(result.stdout).toContain("Never write or edit files on the repository's default branch (such as `main`, `master`, or `trunk`); perform all file-writing work on an authorized task/feature branch.")
    expect(result.stdout).toContain("Keep file-writing work sequential by default: reuse one task/feature branch and one active worktree for sequential tasks and stories within the same feature, and do not create a worktree per story.")
    expect(result.stdout).toContain("Keep one active implementation task and one open PR by default.")
    expect(result.stdout).toContain("Never run concurrent file writers in the same mutable checkout: run parallel writers only when each has a separate workspace, and serialize writers if isolation is unavailable.")
    expect(result.stdout).toContain("If the current checkout must stay untouched because it holds other active or dirty work, use a separately authorized worktree, or use OMP isolated tasks only when the conditions below hold; otherwise stop and escalate.")
    expect(result.stdout).toContain("Branch and worktree creation or switching stay outside the read-only Git Steward and require the project's authorized Git lifecycle.")
    expect(result.stdout).toContain("OMP 19.8.6 task isolation is opt-in: `task.isolation.enabled` defaults to `false`, and `isolated: true` is usable only when that setting is explicitly enabled and plan mode is disabled.")
    expect(result.stdout).toContain("Omitted or non-isolated tasks share the parent checkout, and a batched (`tasks[]`) or background spawn does not itself isolate checkouts.")
    expect(result.stdout).toContain("`task.isolation.apply` defaults to `true`, automatically applying successful isolated-task changes to the parent checkout.")
    expect(result.stdout).toContain("Treat OMP isolated tasks as preserving a parent checkout only when `task.isolation.enabled` is explicitly enabled, plan mode is disabled, every writing task opts in with `isolated: true`, and non-application is explicitly configured (such as `task.isolation.apply: false`).")
    expect(result.stdout).toContain("Profile guidance never changes OMP settings; if any required setting or field is unavailable, serialize writers or use a separately authorized worktree instead.")
    expect(result.stdout).toContain("Discover modules and skills at runtime; do not hardcode a skill-name allowlist or rely on remembered catalogs.")
    expect(result.stdout).toContain("## Story and epic lifecycle gates")
    expect(result.stdout).toContain("Let the current installed BMad router and runtime skill discovery select core roles and workflows on demand for each story or epic; do not hardcode a role allowlist or duplicate BMAD's persona workflows.")
    expect(result.stdout).toContain("Choose BMad's smallest safe, right-sized route.")
    expect(result.stdout).toContain("Keep story `built`, story/ticket `done`, and epic closure distinct, following the exact states in the installed BMAD workflow and project `_bmad/` artifacts.")
    expect(result.stdout).toContain("A story is built only after implementation, proportionate verification/tests, and the workflow's required review succeed with reported evidence.")
    expect(result.stdout).toContain("A standalone code review or local commit never marks a ticket done: user or BMAD Product Owner acceptance marks `done` in the configured tracker.")
    expect(result.stdout).toContain("Close an epic only after all relevant stories reach the required state and the BMAD retrospective and closure checks finish with user/PO confirmation.")
    expect(result.stdout).toContain("Before considering any story built, run the proportionate tests/checks and review required by the selected BMAD route, project policy, and change risk. Rerun affected checks after the last edit; report only verification actually performed and never claim skipped or unrun checks passed.")
    expect(result.stdout).toContain("Only when the task explicitly authorizes committing and repository policy permits, create a selective local commit after checks and review succeed: stage and commit only the task-owned paths, never unrelated or user-owned changes.")
    expect(result.stdout).toContain("A local commit is a local milestone, distinct from push, opening or updating a PR, and merge; never push or merge merely because a local commit was authorized or created.")
    expect(result.stdout).toContain("Push, opening a PR, updating a PR, posting external review replies, and merging are separate remote actions. Each requires its own applicable explicit user authorization—permission for one action never implies the next.")
    expect(result.stdout).toContain("Merge only when explicitly authorized and required checks and reviews have passed.")
    expect(result.stdout).toContain("For review findings, fix within the authorized scope, rerun the affected checks/tests, commit or push fixes only with the applicable authorization, and update the same authorized PR; never open a replacement PR to bypass or evade review findings.")
    expect(result.stdout).toContain("dispatching through the `bmad-qa` wrapper")
    expect(result.stdout).toContain("Do not involve Murat in routine, low-risk stories already covered by the workflow's proportionate checks and review.")
    expect(result.stdout).toContain("Route Clio (the BMAD Creative Director) only for creative, brainstorming, or other non-code work—never for coding or implementation.")
    expect(result.stdout).toContain("dispatched through `bmad-ux-designer`")
    expect(result.stdout).toContain("Resolve the current workflow/skill identifiers for Murat, Clio, and Sally dynamically through the installed BMad router and runtime manifest rather than hardcoding skill IDs; these are contextual routing triggers, not machine-enforced constraints.")
    expect(result.stdout).not.toContain("never fall back to freestyle work")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("the profile ships exactly the BMAD status and resume commands", async () => {
  const commands = new URL("../agent/commands/", import.meta.url)
  expect((await readdir(commands)).sort()).toEqual([
    "bmad:resume.md",
    "bmad:status.md",
  ])

  const status = await Bun.file(new URL("./bmad:status.md", commands)).text()
  expect(status).toContain("description: Show the current BMAD position in this project")
  expect(status).toContain("This command is read-only.")

  const resume = await Bun.file(new URL("./bmad:resume.md", commands)).text()
  expect(resume).toContain("description: Resume active BMAD work in this project")
  expect(resume).toContain("its next step is already authorized")
  expect(resume).toContain("Never guess.")
})
