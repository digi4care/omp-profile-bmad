import { expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { getAgentDir, setAgentDir } from "@oh-my-pi/pi-utils/dirs"
import { discoverAgents, getAgent } from "../node_modules/@oh-my-pi/pi-coding-agent/src/task/discovery.ts"

const wrappers = [
  "bmad-analyst",
  "bmad-pm",
  "bmad-po",
  "bmad-architect",
  "bmad-dev",
  "bmad-ux-designer",
  "bmad-qa",
]

test("OMP TaskTool discovery + getAgent selects each BMAD wrapper", async () => {
  const previous = getAgentDir()
  const root = await mkdtemp(path.join(os.tmpdir(), "bmad-selection-"))
  try {
    const profileRoot = path.join(root, "profile")
    const agentsDir = path.join(profileRoot, "agents")
    await mkdir(agentsDir, { recursive: true })
    await cp(path.resolve("agent", "agents"), agentsDir, { recursive: true })
    setAgentDir(profileRoot)
    const discovered = await discoverAgents(process.cwd(), os.homedir())
    for (const name of wrappers) {
      const agent = getAgent(discovered.agents, name)
      expect(agent).toBeDefined()
      expect(agent?.name).toBe(name)
    }
  } finally {
    setAgentDir(previous)
    await rm(root, { recursive: true, force: true })
  }
})
