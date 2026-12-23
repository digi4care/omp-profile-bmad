import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"
import { getAgentDir } from "@oh-my-pi/pi-utils/dirs"
import { BmadModuleManager } from "./application/bmad-module-manager.ts"
import { registerBmadCommand } from "./commands/bmad.ts"
import { registerBmadTaskAgentGuard } from "./task-agent-guard.ts"

export default function bmadManagerExtension(pi: ExtensionAPI): void {
	const manager = new BmadModuleManager()
	registerBmadCommand(pi, async () => getAgentDir(), manager)
	registerBmadTaskAgentGuard(pi, async () => getAgentDir())
}
