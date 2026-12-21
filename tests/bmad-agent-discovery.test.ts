import { expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { getAgentDir, setAgentDir } from "@oh-my-pi/pi-utils/dirs"
import { discoverAgents } from "../node_modules/@oh-my-pi/pi-coding-agent/src/task/discovery.ts"

const wrappers = [
  "bmad-analyst",
  "bmad-pm",
  "bmad-po",
  "bmad-architect",
  "bmad-dev",
  "bmad-ux-designer",
  "bmad-qa",
]

const expectedSkills: Record<string, string> = {
  "bmad-analyst": "bmad-agent-analyst",
  "bmad-pm": "bmad-agent-pm",
  "bmad-po": "bmad-agent-po",
  "bmad-architect": "bmad-agent-architect",
  "bmad-dev": "bmad-agent-dev",
  "bmad-ux-designer": "bmad-agent-ux-designer",
  "bmad-qa": "bmad-tea",
}

test("OMP discovers all seven BMAD wrappers with exact autoloadSkills", async () => {
  const previous = getAgentDir()
  const root = await mkdtemp(path.join(os.tmpdir(), "bmad-discovery-"))
  try {
    const profileRoot = path.join(root, "profile")
    const agentsDir = path.join(profileRoot, "agents")
    await mkdir(agentsDir, { recursive: true })
    await cp(path.resolve("agent", "agents"), agentsDir, { recursive: true })
    setAgentDir(profileRoot)
    const result = await discoverAgents(process.cwd(), os.homedir())
    const names = result.agents.map(a => a.name)
    for (const wrapper of wrappers) {
      expect(names).toContain(wrapper)
      const agent = result.agents.find(a => a.name === wrapper)
      expect(agent?.autoloadSkills).toEqual([expectedSkills[wrapper]])
    }
  } finally {
    setAgentDir(previous)
    await rm(root, { recursive: true, force: true })
  }
})
