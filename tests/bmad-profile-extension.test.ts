import { expect, test } from "bun:test"
import { registerBmadProfileCommands } from "../agent/bmad-skills.ts"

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

  expect([...commands.keys()]).toEqual(["bmad-init", "bmad-update", "bmad-remove"])
  expect(downloadCalls).toBe(0)
})
