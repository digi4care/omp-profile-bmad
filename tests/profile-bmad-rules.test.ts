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
    expect(result.stdout).toContain("follow the canonical Git preflight, branch, attribution, commit, and closeout contract below alongside the selected BMAD workflow")
    expect(result.stdout).toContain("This contract applies to every primary or delegated file-writing worker.")
    expect(result.stdout).toContain("Record the initial state as the baseline. Never edit the default branch.")
    expect(result.stdout).toContain("identify the Git root, default/current branch, active worktree")
    expect(result.stdout).toContain("staged/unstaged/untracked paths and diffs, relevant task branch and PR, and other active worktrees")
    expect(result.stdout).toContain("for every task, story, or epic, verify and record the correct branch and intended merge target before editing.")
    expect(result.stdout).toContain("a child story may share its parent feature branch only when the approved BMAD workflow explicitly groups them.")
    expect(result.stdout).toContain("Changes made during the task by extensions, hooks, tools, or delegated workers count as task work when they serve the task.")
    expect(result.stdout).toContain("if ownership overlaps the task and cannot be resolved from evidence, pause that path and ask about the specific conflict—not merely report “dirty.”")
    expect(result.stdout).toContain("Do not call the task PR-ready while task-owned changes remain only staged, unstaged, or untracked.")
    expect(result.stdout).toContain("Preserve unrelated paths and never include them; if they leave the checkout dirty, isolate publication/merge in a clean worktree rather than cleaning or overwriting them.")
    expect(result.stdout).toContain("require an empty `git status --porcelain` in the merge worktree; never merge while any tracked or untracked changes remain there.")
    expect(result.stdout).toContain("push or create/update a PR only with applicable explicit authorization.")
    expect(result.stdout).toContain("Review the complete PR diff against its base; request a configured independent reviewer when available, otherwise perform and label a self-review.")
    expect(result.stdout).toContain("A review request is not a completed review.")
    expect(result.stdout).toContain("Report findings to the user with file/line and rationale, or report that review found none.")
    expect(result.stdout).toContain("do not merge with unresolved findings or failed required checks.")
    expect(result.stdout).toContain("Merge only with applicable explicit authorization after review and required checks pass.")
    expect(result.stdout).toContain("for dependent branches, verify each branch's commits and corresponding PR independently, in dependency order.")
    expect(result.stdout).toContain("Before returning to the default branch, confirm no task-owned changes remain in the checkout.")
    expect(result.stdout).toContain("Before deleting a worktree, inspect its status and diffs and confirm all task/extension changes are committed")
    expect(result.stdout).toContain("## Git lifecycle")
    expect(result.stdout).toContain("If existing changes make switching unsafe, preserve them and use a separate task worktree/checkout")
    expect(result.stdout).toContain("Do not omit them because the agent did not create them.")
    expect(result.stdout).toContain("Only when local commits have applicable explicit authorization and repository policy permits, selectively stage and commit all attributed task changes, including extension output")
    expect(result.stdout).toContain("Serialize writers in one checkout; parallel writers need separate workspaces.")
    expect(result.stdout).toContain("Before merging, verify the intended branch/PR base and require an empty `git status --porcelain` in the merge worktree")
    expect(result.stdout).toContain("Do not delete protected or unresolved work.")
    expect(result.stdout).toContain("Discover modules and skills at runtime; do not hardcode a skill-name allowlist or rely on remembered catalogs.")
    expect(result.stdout).toContain("## Story and epic lifecycle gates")
    expect(result.stdout).toContain("Let the current installed BMad router and runtime skill discovery select core roles and workflows on demand for each story or epic; do not hardcode a role allowlist or duplicate BMAD's persona workflows.")
    expect(result.stdout).toContain("Choose BMad's smallest safe, right-sized route.")
    expect(result.stdout).toContain("Keep story `built`, story/ticket `done`, and epic closure distinct, following the exact states in the installed BMAD workflow and project `_bmad/` artifacts.")
    expect(result.stdout).toContain("A story is built only after implementation, proportionate verification/tests, and the workflow's required review succeed with reported evidence.")
    expect(result.stdout).toContain("A standalone code review or local commit never marks a ticket done: user or BMAD Product Owner acceptance marks `done` in the configured tracker.")
    expect(result.stdout).toContain("Close an epic only after all relevant stories reach the required state and the BMAD retrospective and closure checks finish with user/PO confirmation.")
    expect(result.stdout).toContain("Before considering any story built, run the proportionate tests/checks and review required by the selected BMAD route, project policy, and change risk. Rerun affected checks after the last edit; report only verification actually performed and never claim skipped or unrun checks passed.")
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
