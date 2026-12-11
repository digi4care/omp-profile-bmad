import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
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
    expect(result.stdout).toContain("BMAD is the governing method")
    expect(result.stdout).toContain("BMad's smallest safe, right-sized route")
    expect(result.stdout).toContain("Other skills and tools may support the selected BMad route")
    expect(result.stdout).toContain("Pause at required BMad approval gates")
    expect(result.stdout).toContain("`/omp:bmad` manages BMAD runtime modules")
    expect(result.stdout).toContain("It is not the project-work router")
    expect(result.stdout).not.toContain("If no installed BMAD capability fits")
    expect(result.stdout).not.toContain("never fall back to freestyle work")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
