import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"
import { BmadModuleSource } from "../domain/module-source.ts"
import type { BmadModuleManager } from "../application/bmad-module-manager.ts"

type Action = "status" | "tags" | "install" | "update" | "remove"

function parseCommand(args: string): { action: Action; modules: BmadModuleSource[] } {
  const parts = args.trim().split(/\s+/).filter(Boolean)
  const action = (parts.shift() ?? "status").toLowerCase()
  if (!["status", "tags", "install", "update", "remove"].includes(action)) {
    throw new Error("Usage: /omp:bmad [status|tags|install|update|remove] [module[,module...]]")
  }
  const modules = BmadModuleSource.parseArguments(parts)
  if (action === "install" && modules.length === 0) modules.push(BmadModuleSource.parse("method"))
  return { action: action as Action, modules }
}

export function registerBmadCommand(
  pi: Pick<ExtensionAPI, "registerCommand">,
  getAgentDir: () => Promise<string>,
  manager: BmadModuleManager,
): void {
  pi.registerCommand("omp:bmad", {
    description: "Install, update, inspect, or remove BMAD modules in this OMP profile",
    handler: async (args, context) => {
      if (context.agent.kind !== "main") {
        context.ui.notify("Run /omp:bmad from the main session.", "warning")
        return
      }
      try {
        const { action, modules } = parseCommand(args)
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
