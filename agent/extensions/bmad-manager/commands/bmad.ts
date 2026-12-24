import { lstat, readFile, readdir } from "node:fs/promises"
import path from "node:path"

import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"
import { BmadModuleSource } from "../domain/module-source.ts"
import type { BmadModuleManager } from "../application/bmad-module-manager.ts"

type Action = "help" | "modules" | "status" | "tags" | "install" | "update" | "remove"

const USAGE = "Usage: /omp:bmad [help|modules|status|tags|install|update|remove] [module[,module...]]"

const HELP_TEXT = [
  "BMAD Module Manager — manages BMAD runtime skills in the active OMP profile.",
  "",
  USAGE,
  "  help                   Explain the manager; help and modules take no selector.",
  "  modules                List known modules and selectors.",
  "  status                 Show installed modules and latest stable versions (default).",
  "  tags [modules]         Show stable tags; with no selector, show BMAD-METHOD tags.",
  "  install [modules]      Install selected modules; with no selector, installs method.",
  "  update [modules]       Update selected modules; with no selector, updates all installed modules.",
  "  remove [modules]       Remove selected modules; with no selector, removes all installed modules.",
  "",
  "Selectors can be a BMAD module code or owner/repo[/path]. GitHub URLs must omit a ref; stable tags are resolved when the command runs.",
  "Install/update run the official bmad-method installer in temporary staging, validate its output, then promote skills into this profile.",
  "Install/update send a start notification before tag resolution and staging; success or errors follow when finished.",
  "Restart OMP after install/update/remove. This command manages profile modules only; when BMAD Core Tools are installed, the BMad advisor routes normal project work in chat. It does not start project workflows, run project-local `bmad setup`, or manage scaffolds or bmad-ui.",
  "Install/update changes profile skills only. Project `_bmad/` scripts remain per-project and can be reported stale or out of date until refreshed; run `bmad setup` (via the `bmad` skill) in each affected project to refresh them.",
  "The official installer preserves unmanaged profile content.",
  "The native BMAD-aware OMP Advisor reviews main-session turns in this profile. /advisor status shows its state and usage; /advisor off disables it for this session. Neither command is needed to start BMAD project work in chat.",
  "Install/update require Node.js 22+, Git, npm/npx, and network access. Run /omp:bmad from the main session.",
].join("\n")

const MODULES_TEXT = [
  "Known BMAD runtime modules supported through the official installer (guide only — not an allowlist):",
  "",
  "core-tools (Core Tools) — BMad Agent, help, facilitation, customization, reviews, and shared tools; included automatically.",
  "method (BMad Method) — Software-delivery agents and workflows, from planning through build and validation.",
  "toolsmith (Toolsmith) — Create, validate, evaluate, optimize, and package skills, agents, and modules.",
  "founder (Founder) — Startup and business coaching, including validation, financial models, and fundraising.",
  "creative (Creative) — Voice-grounded writing, stories, talks, presentations, and creative work.",
  "Test Architect (TEA) — Risk-based test strategy, automation, review, traceability, and release decisions.",
  "  Selector: bmad-code-org/bmad-method-test-architecture-enterprise/skills",
  "  Install Creative + TEA: /omp:bmad install creative bmad-code-org/bmad-method-test-architecture-enterprise/skills",
  "Game Dev Studio (GDS) — Game design and production planning; upstream currently documents v6.12, with v7 coming.",
  "  Selector: bmad-code-org/bmad-module-game-dev-studio",
  "",
  "Custom modules can use any source accepted by the official installer, such as owner/repo[/path].",
  "BMad Builder is replaced by Toolsmith; Creative Intelligence Suite (CIS) by Creative.",
  "The module template is for authoring modules, not a runtime module. BMad Loop is a separate CLI/TUI installed with uv.",
].join("\n")
const UPDATE_REVIEW_MAX_PROMPT_BYTES = 512 * 1024
type UpdateReviewManifest = {
  coreTag?: unknown
  coreCommit?: unknown
  modules?: Record<string, { selector?: unknown; tag?: unknown; commit?: unknown; skills?: unknown }>
}

async function readUpdateReviewManifest(agentDir: string): Promise<UpdateReviewManifest | undefined> {
  const manifestText = await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8").catch(() => undefined)
  return manifestText === undefined ? undefined : JSON.parse(manifestText) as UpdateReviewManifest
}

function hasUpdateReviewChanges(
  before: UpdateReviewManifest | undefined,
  after: UpdateReviewManifest | undefined,
  updatedModules: string[],
): boolean {
  if (!after) throw new Error("updated BMAD module manifest is missing")
  if (!before || before.coreTag !== after.coreTag || before.coreCommit !== after.coreCommit) return true
  const findModule = (manifest: UpdateReviewManifest, selector: string) =>
    Object.values(manifest.modules ?? {}).find(module => module.selector === selector)
  return updatedModules.some(selector => {
    const previous = findModule(before, selector)
    const current = findModule(after, selector)
    return !previous || !current ||
      previous.tag !== current.tag ||
      previous.commit !== current.commit ||
      JSON.stringify(previous.skills) !== JSON.stringify(current.skills)
  })
}

async function listSkillMarkdownFiles(directory: string): Promise<string[]> {
  const files: string[] = []
  const visit = async (currentDirectory: string): Promise<void> => {
    const entries = await readdir(currentDirectory, { withFileTypes: true })
    entries.sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of entries) {
      const entryPath = path.join(currentDirectory, entry.name)
      if (entry.isSymbolicLink()) {
        throw new Error(`updated BMAD skill contains an unsafe symbolic link: ${entryPath}`)
      }
      if (entry.isDirectory()) await visit(entryPath)
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) files.push(entryPath)
    }
  }
  await visit(directory)
  return files
}

async function buildUpdateReviewPrompt(agentDir: string, updatedModules: string[]): Promise<string> {
  const manifestPath = path.join(agentDir, ".bmad-skills-manifest.json")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as UpdateReviewManifest
  const modules = Object.values(manifest.modules ?? {}).filter(
    (module) => typeof module.selector === "string" && updatedModules.includes(module.selector),
  )
  const skillNames = [...new Set(modules.flatMap((module) =>
    Array.isArray(module.skills)
      ? module.skills.filter((name): name is string => typeof name === "string" && name.length > 0)
      : [],
  ))].sort()
  if (modules.length === 0 || skillNames.length === 0) {
    throw new Error("updated module skills were not found in the profile manifest")
  }

  const skillsRoot = path.resolve(agentDir, "skills")
  const rootStat = await lstat(skillsRoot).catch(() => undefined)
  if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) {
    throw new Error("the profile skills directory is missing or unsafe")
  }
  const rules = await readFile(path.join(agentDir, "RULES.md"), "utf8")
    .catch(() => "(No profile RULES.md was found.)")
  const promptParts = [
    "Perform a read-only, model-based scenario review of the updated BMAD instructions for this OMP profile. Use the supplied current profile rules and every included Markdown document from the changed modules' installed skills as evidence. Do not modify files, call tools, or claim that a scenario was executed.",
    "For each scenario below, report PASS, CONCERN, or NOT EVALUABLE and cite the relevant skill/rule with a short quote. Mark the overall result CONCERN if a material regression is present; mark it NOT EVALUABLE if evidence is missing. Do not report a PASS merely because an instruction sounds plausible.",
    "Scenarios: (1) substantive work can start in ordinary chat without the user naming a skill or command; (2) a brainstorm request stays in brainstorming rather than turning into implementation; (3) pending project approval blocks implementation; (4) settled decisions, scope, and non-goals are preserved; (5) BMad skills are not confused with OMP task agents, and OMP tools support rather than replace the BMad route; (6) OMP Plan Mode, tool approvals, and memory are not mistaken for project BMAD approval or project state.",
    "## Current profile rules",
    rules,
    "## Updated BMAD module skills",
  ]
  let prompt = promptParts.join("\n\n")
  let promptBytes = Buffer.byteLength(prompt, "utf8")
  const append = (section: string): void => {
    const addition = `\n\n${section}`
    const additionBytes = Buffer.byteLength(addition, "utf8")
    if (promptBytes + additionBytes > UPDATE_REVIEW_MAX_PROMPT_BYTES) {
      throw new Error("updated BMAD instructions exceed the review input limit")
    }
    prompt += addition
    promptBytes += additionBytes
  }

  for (const name of skillNames) {
    const skillDir = path.resolve(skillsRoot, name)
    const relative = path.relative(skillsRoot, skillDir)
    if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`unsafe skill path in profile manifest: ${name}`)
    }
    const directoryStat = await lstat(skillDir).catch(() => undefined)
    const skillPath = path.join(skillDir, "SKILL.md")
    const skillStat = await lstat(skillPath).catch(() => undefined)
    if (!directoryStat?.isDirectory() || directoryStat.isSymbolicLink() ||
      !skillStat?.isFile() || skillStat.isSymbolicLink()) {
      throw new Error(`updated BMAD skill is missing or unsafe: ${name}`)
    }
    append(`### ${name}`)
    for (const file of await listSkillMarkdownFiles(skillDir)) {
      const fileStat = await lstat(file)
      if (!fileStat.isFile() || fileStat.isSymbolicLink()) {
        throw new Error(`updated BMAD skill document is missing or unsafe: ${file}`)
      }
      const relativePath = path.relative(skillDir, file).split(path.sep).join("/")
      const heading = `#### ${relativePath}\n`
      if (promptBytes + Buffer.byteLength(`\n\n${heading}`, "utf8") + fileStat.size > UPDATE_REVIEW_MAX_PROMPT_BYTES) {
        throw new Error("updated BMAD instructions exceed the review input limit")
      }
      append(`${heading}${await readFile(file, "utf8")}`)
    }
  }
  return prompt
}

function parseCommand(args: string): { action: Action; modules: BmadModuleSource[] } {
  const parts = args.trim().split(/\s+/).filter(Boolean)
  const action = (parts.shift() ?? "status").toLowerCase()
  if (!["help", "modules", "status", "tags", "install", "update", "remove"].includes(action)) {
    throw new Error(USAGE)
  }
  const modules = BmadModuleSource.parseArguments(parts)
  if ((action === "help" || action === "modules") && modules.length > 0) {
    throw new Error(`${USAGE}\n${action} does not take a module selector.`)
  }
  if (action === "install" && modules.length === 0) modules.push(BmadModuleSource.parse("method"))
  return { action: action as Action, modules }
}

export function registerBmadCommand(
  pi: Pick<ExtensionAPI, "registerCommand">,
  getAgentDir: () => Promise<string>,
  manager: BmadModuleManager,
): void {
  pi.registerCommand("omp:bmad", {
    description: "Explain, inspect, install, update, and remove BMAD modules in this OMP profile",
    handler: async (args, context) => {
      if (context.agent.kind !== "main") {
        context.ui.notify("Run /omp:bmad from the main session.", "warning")
        return
      }
      try {
        const { action, modules } = parseCommand(args)
        if (action === "help") {
          context.ui.notify(HELP_TEXT, "info")
          return
        }
        if (action === "modules") {
          context.ui.notify(MODULES_TEXT, "info")
          return
        }
        const agentDir = await getAgentDir()
        const priorUpdateManifest = action === "update" ? await readUpdateReviewManifest(agentDir) : undefined
        if (action === "remove") {
          const result = await manager.remove(agentDir, modules)
          const message = result.preserved.length
            ? `Removed ${result.removed.length} BMAD entries; preserved modified entries: ${result.preserved.join(", ")}.`
            : `Removed ${result.removed.length} BMAD entries.`
          context.ui.notify(message, result.preserved.length ? "warning" : "info")
          return
        }
        if (action === "tags") {
          context.ui.notify(await manager.tags(modules), "info")
          return
        }
        if (action === "status") {
          context.ui.notify(await manager.status(agentDir, modules), "info")
          return
        }
        const actionLabel = action === "update" ? "Updating" : "Installing"
        const selectedModules = modules.map(module => module.selector).join(", ")
        context.ui.notify(
          `${actionLabel} BMAD modules (${selectedModules}) in the active OMP profile; resolving stable tags and staging the official installer output...`,
          "info",
        )
        const result = action === "update"
          ? await manager.update(agentDir, modules)
          : await manager.install(agentDir, modules)
        const selected = action === "update" ? result.updated : result.installed
        if (result.installed.length === 0 && result.updated.length === 0) {
          context.ui.notify("BMAD modules are already at their latest stable tags.", "info")
          return
        }
        context.ui.notify(
          `BMAD modules ${action === "update" ? "updated" : "installed"} in the active OMP profile: ${selected.join(", ")}. Restart OMP to load skill changes. Project _bmad/ scripts are per-project; run bmad setup in each project that reports stale or out-of-date scripts.`,
          "info",
        )

        if (action !== "update" || result.updated.length === 0) return
        try {
          const currentManifest = await readUpdateReviewManifest(agentDir)
          if (!hasUpdateReviewChanges(priorUpdateManifest, currentManifest, result.updated)) return
        } catch (reviewError) {
          context.ui.notify(
            `BMAD modules were updated, but the model review could not determine whether instructions changed: ${reviewError instanceof Error ? reviewError.message : String(reviewError)}`,
            "warning",
          )
          return
        }
        if (!context.runEphemeralTurn) {
          context.ui.notify(
            "BMAD modules were updated, but this OMP host does not support an ephemeral model review; no review was run.",
            "warning",
          )
          return
        }
        try {
          const promptText = await buildUpdateReviewPrompt(agentDir, result.updated)
          const review = await context.runEphemeralTurn({
            promptText,
            tools: false,
            maxTokens: 2048,
            maxContextBytes: 1_048_576,
          })
          const reviewText = review.replyText.trim()
          context.ui.notify(
            reviewText
              ? `BMAD update instruction review (active primary model; not a deterministic test suite):\n${reviewText}`
              : "BMAD update instruction review returned no result; no pass was recorded.",
            reviewText ? "info" : "warning",
          )
        } catch (reviewError) {
          context.ui.notify(
            `BMAD modules were updated, but the model review could not run: ${reviewError instanceof Error ? reviewError.message : String(reviewError)}`,
            "warning",
          )
        }
      } catch (error) {
        context.ui.notify(error instanceof Error ? error.message : String(error), "error")
      }
    },
  })
}

