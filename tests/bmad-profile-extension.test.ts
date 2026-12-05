import { expect, mock, test } from "bun:test"
import { chmod, mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { registerBmadProfileCommands } from "../agent/bmad-skills.ts"
let mockAgentDirectory = "/tmp/unused-agent-dir"
mock.module("@oh-my-pi/pi-utils/dirs", () => ({
  getAgentDir: async () => mockAgentDirectory,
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

test("accepts restart and attempts to start the UI", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-restart-test-"))
  const previousAgentDirectory = mockAgentDirectory
  mockAgentDirectory = path.join(cwd, "profile-agent")
  try {
    const commands = new Map<string, { handler(args: string, context: unknown): Promise<void> }>()
    const pi = {
      registerCommand(name: string, command: { handler(args: string, context: unknown): Promise<void> }) {
        commands.set(name, command)
      },
      on() {},
    }
    bmadUiExtension(pi as never)
    const messages: string[] = []
    await commands.get("omp:bmad-ui")!.handler("restart", {
      agent: { kind: "main" },
      cwd,
      ui: { notify(message: string) { messages.push(message) } },
    })

    expect(messages[0]).toContain("Could not find a bmad-ui checkout")
    expect(messages[0]).not.toContain("Usage:")
  } finally {
    await rm(cwd, { recursive: true, force: true })
    mockAgentDirectory = previousAgentDirectory
  }
})

test("restarts and stops a running project-local UI server", async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-process-test-"))
  const agentDir = path.join(cwd, "profile-agent")
  const uiDir = path.join(cwd, "_bmad-ui")
  const binDir = path.join(cwd, "bin")
  const logFile = path.join(cwd, "server.log")
  const previousAgentDirectory = mockAgentDirectory
  const previousPath = process.env.PATH
  const previousTestLog = process.env.BMAD_TEST_LOG
  let stopCommand: (() => Promise<void>) | undefined
  mockAgentDirectory = agentDir
  try {
    await mkdir(path.join(uiDir, "node_modules"), { recursive: true })
    await mkdir(binDir, { recursive: true })
    await writeFile(path.join(uiDir, "package.json"), JSON.stringify({
      name: "bmad-ui",
      scripts: { dev: "vite" },
    }))
    const fakeNpm = path.join(binDir, "npm")
    await writeFile(fakeNpm, `#!/bin/sh
echo start >> "$BMAD_TEST_LOG"
echo "Local: http://127.0.0.1:4173/"
trap 'echo stop >> "$BMAD_TEST_LOG"; exit 0' TERM INT
while :; do sleep 0.1; done
`)
    await chmod(fakeNpm, 0o755)
    process.env.PATH = `${binDir}:${previousPath ?? ""}`
    process.env.BMAD_TEST_LOG = logFile

    const commands = new Map<string, { handler(args: string, context: unknown): Promise<void> }>()
    const pi = {
      registerCommand(name: string, command: { handler(args: string, context: unknown): Promise<void> }) {
        commands.set(name, command)
      },
      on() {},
    }
    bmadUiExtension(pi as never)
    const messages: string[] = []
    const context = {
      agent: { kind: "main" },
      cwd,
      ui: { notify(message: string) { messages.push(message) } },
    }
    const handler = commands.get("omp:bmad-ui")!.handler
    stopCommand = () => handler("stop", context)

    await handler("start", context)
    await handler("restart", context)
    await handler("stop", context)

    expect(messages).toEqual([
      "bmad-ui is running at http://127.0.0.1:4173/",
      "bmad-ui is running at http://127.0.0.1:4173/",
      "bmad-ui stopped.",
    ])
    expect(await readFile(logFile, "utf8")).toBe("start\nstop\nstart\nstop\n")
  } finally {
    try {
      await stopCommand?.()
    } finally {
      mockAgentDirectory = previousAgentDirectory
      if (previousPath === undefined) delete process.env.PATH
      else process.env.PATH = previousPath
      if (previousTestLog === undefined) delete process.env.BMAD_TEST_LOG
      else process.env.BMAD_TEST_LOG = previousTestLog
      await rm(cwd, { recursive: true, force: true })
    }
  }
})

test("registers the BMAD manager without fetching tags on profile activation", () => {
  const commands = new Map<string, unknown>()
  let tagLookups = 0
  const pi = {
    registerCommand(name: string, command: unknown) {
      commands.set(name, command)
    },
  }

  registerBmadProfileCommands(
    pi as never,
    async () => "/tmp/unused-agent-dir",
    {
      listTags: async () => {
        tagLookups += 1
        throw new Error("tag lookup must wait for an explicit command")
      },
    },
  )

  expect([...commands.keys()]).toEqual(["omp:bmad"])
  expect(tagLookups).toBe(0)
})

test("the default BMAD command reports installed state and stable tags", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-status-test-"))
  try {
    const commands = new Map<string, unknown>()
    const pi = {
      registerCommand(name: string, command: unknown) {
        commands.set(name, command)
      },
    }
    registerBmadProfileCommands(pi as never, async () => agentDir, {
      listTags: async () => [
        { tag: "v7.1.0", commit: "71".repeat(20) },
        { tag: "v7.2.0", commit: "72".repeat(20) },
        { tag: "v6.0.0-Beta.8", commit: "beta".repeat(10) },
        { tag: "web-bundles-v1.0.0", commit: "web".repeat(13) },
      ],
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
    expect(notifications[0]).toContain("Latest stable tag: v7.2.0 @ " + "72".repeat(20))
    expect(notifications[0]).toContain("Stable tags: v7.2.0 (latest stable), v7.1.0")
    expect(notifications[0]).not.toContain("web-bundles-v1.0.0")
    expect(notifications[0]).not.toContain("v6.0.0-Beta.8")
  } finally {
    await rm(agentDir, { recursive: true, force: true })
  }
})
