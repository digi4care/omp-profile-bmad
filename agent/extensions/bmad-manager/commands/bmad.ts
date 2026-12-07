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
  "Unmanaged collisions and locally modified skills are preserved. Remove acts immediately and deletes only unchanged manager-owned skills no remaining module owns.",
  "Restart OMP after install/update/remove. This command does not run project-local `bmad setup` or manage scaffolds or bmad-ui.",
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
          `${actionLabel} BMAD modules (${selectedModules}) in the active profile; resolving stable tags and staging the official installer output...`,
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
          `BMAD modules ${action === "update" ? "updated" : "installed"} in the active OMP profile: ${selected.join(", ")}. Restart OMP to load skill changes.`,
          "info",
        )
      } catch (error) {
        context.ui.notify(error instanceof Error ? error.message : String(error), "error")
      }
    },
  })
}

