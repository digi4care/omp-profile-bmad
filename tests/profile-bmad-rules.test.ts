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
    expect(result.stdout).toContain("Use native OMP task agents only when independent or parallel execution is useful")
    expect(result.stdout).toContain("OMP tool approvals govern tool execution; they do not replace a BMAD or project-specific approval gate")
    expect(result.stdout).toContain("`/omp:bmad` manages BMAD runtime modules")
    expect(result.stdout).toContain("not the project-work router and is not required")
    expect(result.stdout).toContain("This binding applies equally when work starts through a BMAD helper command or skill")
    expect(result.stdout).toContain("use `github-workflow` for the Git preflight and lifecycle rather than replacing or bypassing either workflow")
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
