import { expect, mock, test } from "bun:test"
let mockAgentDirectory = "/tmp/unused-agent-dir"
mock.module("@oh-my-pi/pi-utils/dirs", () => ({
  getAgentDir: async () => mockAgentDirectory,
}))

const { default: bmadExtension } = await import("../agent/extensions/bmad-manager/index.ts")

test("registers only the BMAD runtime-module command", () => {
  const commands = new Map<string, unknown>()
  const pi = {
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
    on() {},
  }

  bmadExtension(pi as never)

  expect([...commands.keys()]).toEqual(["omp:bmad"])
})
