import { expect, mock, test } from "bun:test"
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

  expect([...commands.keys()]).toEqual([
    "omp:bmad-ui",
    "omp:bmad-ui-stop",
    "omp:bmad-init",
    "omp:bmad-update",
    "omp:bmad-remove",
  ])
})

test("registers lifecycle commands without downloading skills on profile activation", () => {
  const commands = new Map<string, unknown>()
  let downloadCalls = 0
  const pi = {
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
  }

  registerBmadProfileCommands(
    pi as never,
    async () => "/tmp/unused-agent-dir",
    async () => {
      downloadCalls += 1
      throw new Error("download must wait for an explicit command")
    },
  )

  expect([...commands.keys()]).toEqual(["omp:bmad-init", "omp:bmad-update", "omp:bmad-remove"])
  expect(downloadCalls).toBe(0)
})
