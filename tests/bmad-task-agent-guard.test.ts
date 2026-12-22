import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  BMAD_TASK_WRAPPER_SKILLS,
  evaluateBmadTaskAgentGuard,
  formatMissingPersonaSkillReason,
  getBmadTaskAgentRefs,
  isBmadTaskWrapperName,
  personaSkillPath,
  registerBmadTaskAgentGuard,
} from "../agent/extensions/bmad-manager/task-agent-guard.ts"

const wrappers = [
  "bmad-analyst",
  "bmad-pm",
  "bmad-po",
  "bmad-architect",
  "bmad-dev",
  "bmad-ux-designer",
  "bmad-qa",
] as const

test("all seven BMAD wrappers are registered in the guard map", () => {
  expect(Object.keys(BMAD_TASK_WRAPPER_SKILLS)).toEqual(wrappers)
  expect(Object.keys(BMAD_TASK_WRAPPER_SKILLS)).toHaveLength(7)
})

test("each wrapper maps to its namespaced persona skill", () => {
  for (const wrapper of wrappers) {
    expect(isBmadTaskWrapperName(wrapper)).toBe(true)
  }
  expect(isBmadTaskWrapperName("task")).toBe(false)
  expect(isBmadTaskWrapperName("bmad-unknown")).toBe(false)
})

test("getBmadTaskAgentRefs collects single and batched task agents without duplicates", () => {
  const refs = getBmadTaskAgentRefs({
    agent: "bmad-analyst",
    tasks: [
      { agent: "bmad-pm" },
      { agent: "bmad-analyst" },
      { agent: "task" },
      { agent: "bmad-qa" },
      null,
    ],
  })
  expect(refs.map(r => r.agent)).toEqual(["bmad-analyst", "bmad-pm", "bmad-qa"])
})

test("evaluateBmadTaskAgentGuard passes when persona skills exist", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    for (const skill of Object.values(BMAD_TASK_WRAPPER_SKILLS)) {
      await mkdir(path.join(agentDir, "skills", skill), { recursive: true })
      await writeFile(path.join(agentDir, "skills", skill, "SKILL.md"), `# ${skill}\n`)
    }
    const result = await evaluateBmadTaskAgentGuard({ agent: "bmad-analyst", tasks: [{ agent: "bmad-dev" }] }, agentDir)
    expect(result.block).toBe(false)
    expect(result.missing).toEqual([])
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})

test("evaluateBmadTaskAgentGuard blocks missing persona skill and aggregates batched missing names", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    // only analyst present
    await mkdir(path.join(agentDir, "skills", "bmad-agent-analyst"), { recursive: true })
    await writeFile(path.join(agentDir, "skills", "bmad-agent-analyst", "SKILL.md"), "# x\n")
    const result = await evaluateBmadTaskAgentGuard(
      { tasks: [{ agent: "bmad-analyst" }, { agent: "bmad-pm" }, { agent: "bmad-dev" }] },
      agentDir,
    )
    expect(result.block).toBe(true)
    expect(result.missing.map(m => m.agent)).toEqual(["bmad-pm", "bmad-dev"])
    expect(result.reason).toContain("bmad-pm")
    expect(result.reason).toContain("bmad-dev")
    expect(result.reason).not.toContain("bmad-analyst")
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})

test("evaluateBmadTaskAgentGuard treats unreadable (non-file) skill path as missing", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    const skillDir = path.join(agentDir, "skills", "bmad-agent-analyst")
    await mkdir(skillDir, { recursive: true })
    // SKILL.md is a directory, not a file -> lstat isFile false
    await mkdir(path.join(skillDir, "SKILL.md"), { recursive: true })
    const result = await evaluateBmadTaskAgentGuard({ agent: "bmad-analyst" }, agentDir)
    expect(result.block).toBe(true)
    expect(result.missing).toHaveLength(1)
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})

test("evaluateBmadTaskAgentGuard lets built-ins and unknown agents pass", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    const result = await evaluateBmadTaskAgentGuard({ agent: "task", tasks: [{ agent: "scout" }] }, agentDir)
    expect(result.block).toBe(false)
    expect(result.missing).toEqual([])
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})

test("registerBmadTaskAgentGuard blocks task tool_call with missing skill", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    const handlers: Array<(e: { toolName: string; input: unknown }) => Promise<{ block: true; reason: string } | undefined>> = []
    registerBmadTaskAgentGuard(
      { on(_e, h) { handlers.push(h) } },
      async () => agentDir,
    )
    const handler = handlers[0]!
    // non-task tool passes through
    expect(await handler({ toolName: "read", input: { agent: "bmad-analyst" } })).toBeUndefined()
    // task with missing skill blocks
    const blocked = await handler({ toolName: "task", input: { agent: "bmad-qa" } })
    expect(blocked?.block).toBe(true)
    expect(blocked?.reason).toContain("bmad-tea")
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})

test("formatMissingPersonaSkillReason includes path and install hint", () => {
  const reason = formatMissingPersonaSkillReason([
    { agent: "bmad-dev", skill: "bmad-agent-dev", path: "/tmp/skills/bmad-agent-dev/SKILL.md" },
  ])
  expect(reason).toContain("bmad-dev -> bmad-agent-dev")
  expect(reason).toContain("/tmp/skills/bmad-agent-dev/SKILL.md")
  expect(reason).toContain("/omp:bmad")
})

test("personaSkillPath joins agentDir/skills/skill/SKILL.md", () => {
  expect(personaSkillPath("/a", "bmad-agent-dev")).toBe("/a/skills/bmad-agent-dev/SKILL.md")
})

test("whitespace-padded BMAD wrapper names are treated as the corresponding wrapper", () => {
  for (const wrapper of wrappers) {
    expect(isBmadTaskWrapperName(`  ${wrapper}  `)).toBe(false)
    expect(isBmadTaskWrapperName(wrapper)).toBe(true)
  }
  const paddedRefs = getBmadTaskAgentRefs({ agent: "  bmad-qa  " })
  expect(paddedRefs).toEqual([{ agent: "bmad-qa", skill: "bmad-tea" }])
})

test("evaluateBmadTaskAgentGuard blocks padded wrapper with missing persona skill", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-guard-"))
  try {
    const result = await evaluateBmadTaskAgentGuard({ agent: "  bmad-qa  " }, agentDir)
    expect(result.block).toBe(true)
    expect(result.missing).toHaveLength(1)
    expect(result.missing[0]?.agent).toBe("bmad-qa")
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})
