import { expect, mock, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { registerBmadProfileCommands } from "../agent/bmad-skills.ts"
mock.module("@oh-my-pi/pi-utils/dirs", () => ({
  getAgentDir: async () => "/tmp/unused-agent-dir",
}))

const { default: bmadUiExtension } = await import("../agent/extensions/bmad-ui.ts")

test("registers all BMAD profile commands under the OMP namespace", () => {
  const commands = new Map<string, unknown>()
  const pi = {
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
    on() {},
  }

  bmadUiExtension(pi as never)

  expect([...commands.keys()]).toEqual(["omp:bmad-ui", "omp:bmad-ui-stop", "omp:bmad"])
})

test("registers the BMAD manager without fetching releases on profile activation", () => {
  const commands = new Map<string, unknown>()
  let releaseLookups = 0
  const pi = {
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
  }

  registerBmadProfileCommands(
    pi as never,
    async () => "/tmp/unused-agent-dir",
    {
      listReleases: async () => {
        releaseLookups += 1
        throw new Error("release lookup must wait for an explicit command")
      },
    },
  )

  expect([...commands.keys()]).toEqual(["omp:bmad"])
  expect(releaseLookups).toBe(0)
})

test("the default BMAD command reports installed state and published stable tags", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-status-test-"))
  try {
    const commands = new Map<string, unknown>()
    const pi = {
      registerCommand(name: string, command: unknown) {
        commands.set(name, command)
      },
    }
    registerBmadProfileCommands(pi as never, async () => agentDir, {
      listReleases: async () => ["v7.1.0", "v7.2.0", "v6.0.0-Beta.8", "web-bundles-v1.0.0"].map(tag => ({
        tag,
        name: tag,
        prerelease: false,
        publishedAt: "",
        url: "",
        body: "",
      })),
    })

    const notifications: string[] = []
    const command = commands.get("omp:bmad") as {
      handler(args: string, context: { agent: { kind: string }; ui: { notify(message: string): void } }): Promise<void>
    }
    await command.handler("", {
      agent: { kind: "main" },
      ui: { notify(message) { notifications.push(message) } },
    })

    expect(notifications[0]).toContain("BMAD skills are not installed")
    expect(notifications[0]).toContain("Latest stable release: v7.2.0")
    expect(notifications[0]).toContain("v7.1.0, v7.2.0 (latest stable)")
    expect(notifications[0]).not.toContain("web-bundles-v1.0.0")
    expect(notifications[0]).toContain("v6.0.0-Beta.8 (pre-release)")
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})
