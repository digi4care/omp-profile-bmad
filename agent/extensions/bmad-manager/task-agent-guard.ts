import { lstat } from "node:fs/promises"
import path from "node:path"

export const BMAD_TASK_WRAPPER_SKILLS = {
  "bmad-analyst": "bmad-agent-analyst",
  "bmad-pm": "bmad-agent-pm",
  "bmad-po": "bmad-agent-po",
  "bmad-architect": "bmad-agent-architect",
  "bmad-dev": "bmad-agent-dev",
  "bmad-ux-designer": "bmad-agent-ux-designer",
  "bmad-qa": "bmad-tea",
} as const

export type BmadTaskWrapperName = keyof typeof BMAD_TASK_WRAPPER_SKILLS
export type BmadPersonaSkillName = (typeof BMAD_TASK_WRAPPER_SKILLS)[BmadTaskWrapperName]

export type BmadTaskAgentRef = {
  agent: BmadTaskWrapperName
  skill: BmadPersonaSkillName
}

export type MissingBmadPersonaSkill = BmadTaskAgentRef & {
  path: string
}

export type BmadTaskAgentGuardResult = {
  block: boolean
  reason?: string
  missing: MissingBmadPersonaSkill[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

export function isBmadTaskWrapperName(value: unknown): value is BmadTaskWrapperName {
  return typeof value === "string" && Object.hasOwn(BMAD_TASK_WRAPPER_SKILLS, value.trim())
}

export function personaSkillPath(agentDir: string, skill: string): string {
  return path.join(agentDir, "skills", skill, "SKILL.md")
}

export function getBmadTaskAgentRefs(input: unknown): BmadTaskAgentRef[] {
  if (!isRecord(input)) return []

  const refs: BmadTaskAgentRef[] = []
  const seen = new Set<BmadTaskWrapperName>()

  const add = (agent: unknown): void => {
    if (typeof agent !== "string") return
    const name = agent.trim()
    if (!isBmadTaskWrapperName(name) || seen.has(name)) return
    seen.add(name)
    refs.push({ agent: name, skill: BMAD_TASK_WRAPPER_SKILLS[name] })
  }

  add(input.agent)

  const tasks = input.tasks
  if (Array.isArray(tasks)) {
    for (const item of tasks) {
      if (!isRecord(item)) continue
      add(item.agent)
    }
  }

  return refs
}

async function skillFileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await lstat(filePath)
    return stat.isFile()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false
    return false
  }
}

export function formatMissingPersonaSkillReason(missing: readonly MissingBmadPersonaSkill[]): string {
  const lines = missing.map(
    entry =>
      `- ${entry.agent} -> ${entry.skill} (missing ${entry.path})`,
  )
  return [
    "BMAD task wrapper blocked: required persona skill is not installed.",
    "The following BMAD task agent wrapper(s) cannot run without their persona skill:",
    ...lines,
    "Install the BMAD module that provides the missing skill(s) (`/omp:bmad status`, then `/omp:bmad install <module>` or the appropriate source), then retry.",
    "Refusing to run the BMAD wrapper without its persona skill.",
  ].join("\n")
}

export async function evaluateBmadTaskAgentGuard(
  input: unknown,
  agentDir: string,
): Promise<BmadTaskAgentGuardResult> {
  const refs = getBmadTaskAgentRefs(input)
  if (refs.length === 0) return { block: false, missing: [] }

  const missing: MissingBmadPersonaSkill[] = []
  for (const ref of refs) {
    const skillPath = personaSkillPath(agentDir, ref.skill)
    if (!(await skillFileExists(skillPath))) {
      missing.push({ ...ref, path: skillPath })
    }
  }

  if (missing.length === 0) return { block: false, missing: [] }
  return { block: true, reason: formatMissingPersonaSkillReason(missing), missing }
}

export function registerBmadTaskAgentGuard(
  pi: {
    on(event: "tool_call", handler: (event: { toolName: string; input: unknown }) => Promise<{ block: true; reason: string } | undefined>): void
  },
  getAgentDirPath: () => Promise<string> = async () => (await import("@oh-my-pi/pi-utils/dirs")).getAgentDir(),
): void {
  pi.on("tool_call", async event => {
    if (event.toolName !== "task") return undefined
    const result = await evaluateBmadTaskAgentGuard(event.input, await getAgentDirPath())
    if (!result.block || !result.reason) return undefined
    return { block: true, reason: result.reason }
  })
}
