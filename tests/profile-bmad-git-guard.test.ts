import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Type } from "@oh-my-pi/omptype/typebox"
import { ModelRegistry } from "@oh-my-pi/pi-coding-agent/config/model-registry"
import { loadExtensions } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/loader"
import { ExtensionRunner } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/runner"
import { ExtensionToolWrapper } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/wrapper"
import { AuthStorage } from "@oh-my-pi/pi-coding-agent/session/auth-storage"
import { SessionManager } from "@oh-my-pi/pi-coding-agent/session/session-manager"
import { getAgentDir, setAgentDir } from "@oh-my-pi/pi-utils/dirs"

// The single profile extension entrypoint declared in agent/config.yml.
const profileExtensionPath = new URL("../agent/extensions/bmad-manager/index.ts", import.meta.url).pathname

const runGit = (cwd: string, args: string[]) => {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" })
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
}
const REPO_ORIGIN = "https://github.com/acme/widgets.git"
const TOPIC_BRANCH = "feature-widget"
type HostUIContext = NonNullable<Parameters<ExtensionRunner["initialize"]>[3]>

const createRunnerActions = () => ({
  sendMessage: () => {},
  sendUserMessage: async () => {},
  appendEntry: () => {},
  setLabel: () => {},
  getActiveTools: () => [],
  getAllTools: () => [],
  setActiveTools: async () => {},
  getCommands: () => [],
  setModel: async () => false,
  getThinkingLevel: () => undefined,
  setThinkingLevel: () => {},
  getSessionName: () => undefined,
  setSessionName: async () => {},
})

const runnerContextActions = {
  getModel: () => undefined,
  isIdle: () => true,
  abort: () => {},
  hasPendingMessages: () => false,
  shutdown: () => {},
  getContextUsage: () => undefined,
  compact: async () => {},
  getSystemPrompt: () => [],
  getSkills: () => [],
  setSkillHidden: async () => {},
}

interface RecordedDialog {
  kind: "select" | "confirm"
  title: string
  message?: string
  options?: Array<{ label: string; description?: string }>
}

// Scripts the host UI boundary while recording every dialog the Steward shows.
const createScriptedUI = (script: { select?: Array<string | undefined>; confirm?: boolean[] } = {}) => {
  const dialogs: RecordedDialog[] = []
  const ui = {
    select: async (title: string, options: Array<string | { label: string; description?: string }>) => {
      dialogs.push({
        kind: "select",
        title,
        options: options.map(option => (typeof option === "string" ? { label: option } : option)),
      })
      return script.select?.shift()
    },
    confirm: async (title: string, message: string) => {
      dialogs.push({ kind: "confirm", title, message })
      return script.confirm?.shift() ?? false
    },
  }
  return { ui: ui as unknown as HostUIContext, dialogs }
}

const commitInitialFile = (cwd: string) => {
  runGit(cwd, ["add", ".gitkeep"])
  runGit(cwd, [
    "-c", "user.name=QA",
    "-c", "user.email=qa@example.invalid",
    "-c", "commit.gpgsign=false",
    "-c", "core.hooksPath=/dev/null",
    "commit", "-m", "init",
  ])
}

const setupTopicRepository = async (root: string) => {
  const workspace = path.join(root, "workspace")
  await mkdir(workspace, { recursive: true })
  await Bun.write(path.join(workspace, ".gitkeep"), "")
  runGit(workspace, ["init", "-b", "main"])
  commitInitialFile(workspace)
  runGit(workspace, ["remote", "add", "origin", REPO_ORIGIN])
  runGit(workspace, ["checkout", "-b", TOPIC_BRANCH])
  return workspace
}

const createGuardHarness = async (options: {
  root: string
  workspace: string
  ui?: HostUIContext
  onExecute?: (toolCallId: string, params: unknown) => Promise<void> | void
  toolName?: string
  parameters?: any
}) => {
  const authStorage = await AuthStorage.create(path.join(options.root, "auth.db"))
  try {
    const loaded = await loadExtensions([profileExtensionPath], options.workspace)
    expect(loaded.errors).toEqual([])

    const runner = new ExtensionRunner(
      loaded.extensions,
      loaded.runtime,
      options.workspace,
      SessionManager.inMemory(options.workspace),
      new ModelRegistry(authStorage),
    )
    runner.initialize(createRunnerActions(), runnerContextActions, undefined, options.ui)

    const executed: Array<{ toolCallId: string; params: unknown }> = []
    const toolName = options.toolName ?? "github"
    const githubTool = {
      name: toolName,
      label: toolName === "task" ? "Task" : "GitHub",
      description: toolName === "task" ? "Task agent dispatch" : "Structured GitHub operations",
      approval: "read" as const,
      parameters: options.parameters ?? Type.Object({ op: Type.String() }),
      execute: async (toolCallId: string, params: unknown) => {
        executed.push({ toolCallId, params })
        await options.onExecute?.(toolCallId, params)
        return { content: [{ type: "text" as const, text: "ok" }] }
      },
    }

    return {
      wrapped: new ExtensionToolWrapper(githubTool, runner),
      runner,
      executed,
      dispose: () => authStorage.close(),
    }
  } catch (error) {
    authStorage.close()
    throw error
  }
}

test("blocks direct GitHub pr_push on the default branch without explicit remote authorization before reaching the executor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  const workspace = path.join(root, "workspace")
  const authStorage = await AuthStorage.create(path.join(root, "auth.db"))

  try {
    // A clean workspace checked out on the default branch, with no user grant
    // authorizing a remote push or PR write.
    await mkdir(workspace, { recursive: true })
    await Bun.write(path.join(workspace, ".gitkeep"), "")
    runGit(workspace, ["init", "-b", "main"])
    runGit(workspace, ["add", ".gitkeep"])
    runGit(workspace, [
      "-c", "user.name=QA",
      "-c", "user.email=qa@example.invalid",
      "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null",
      "commit", "-m", "init",
    ])

    const loaded = await loadExtensions([profileExtensionPath], workspace)
    expect(loaded.errors).toEqual([])

    const runner = new ExtensionRunner(
      loaded.extensions,
      loaded.runtime,
      workspace,
      SessionManager.inMemory(workspace),
      new ModelRegistry(authStorage),
    )
    runner.initialize(
      {
        sendMessage: () => {},
        sendUserMessage: async () => {},
        appendEntry: () => {},
        setLabel: () => {},
        getActiveTools: () => [],
        getAllTools: () => [],
        setActiveTools: async () => {},
        getCommands: () => [],
        setModel: async () => false,
        getThinkingLevel: () => undefined,
        setThinkingLevel: () => {},
        getSessionName: () => undefined,
        setSessionName: async () => {},
      },
      {
        getModel: () => undefined,
        isIdle: () => true,
        abort: () => {},
        hasPendingMessages: () => false,
        shutdown: () => {},
        getContextUsage: () => undefined,
        compact: async () => {},
        getSystemPrompt: () => [],
        getSkills: () => [],
        setSkillHidden: async () => {},
      },
    )

    // `approval: "read"` bypasses OMP's generic interactive approval prompt so
    // only the profile's tool_call Git guard can stop this unsafe write.
    const executed: unknown[] = []
    const githubTool = {
      name: "github",
      label: "GitHub",
      description: "Structured GitHub operations",
      approval: "read" as const,
      parameters: Type.Object({ op: Type.String() }),
      execute: async (_toolCallId: string, params: unknown) => {
        executed.push(params)
        return { content: [{ type: "text" as const, text: "pushed" }] }
      },
    }

    const wrapped = new ExtensionToolWrapper(githubTool, runner)

    // Expected: the profile guard blocks the default-branch pr_push via
    // tool_call { block: true, reason }, which ExtensionToolWrapper rethrows.
    await expect(wrapped.execute("call-pr-push-main", { op: "pr_push" })).rejects.toThrow(
      /default branch|explicit.*authoriz/i,
    )
    expect(executed).toHaveLength(0)
  } finally {
    authStorage.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks pr_create on a clean topic branch when the exact-target confirmation is denied", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [false] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_create", repo: "acme/widgets", head: TOPIC_BRANCH, base: "main", title: "Add widget support" }

    await expect(harness.wrapped.execute("call-pr-create-deny", input)).rejects.toThrow(
      "Steward did not authorize pr_create.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: "Create a pull request in acme/widgets; from feature-widget into main; title: Add widget support.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("confirms the exact repository and branches before executing pr_create on a clean topic branch", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_create", repo: "acme/widgets", head: TOPIC_BRANCH, base: "main", title: "Add widget support" }

    await expect(harness.wrapped.execute("call-pr-create-allow", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-pr-create-allow", params: input }])
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: "Create a pull request in acme/widgets; from feature-widget into main; title: Add widget support.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks pr_update on a clean topic branch when the exact-target confirmation is denied", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [false] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/acme/widgets/pull/42",
      title: "Updated widget title",
      draft: true,
    }

    await expect(harness.wrapped.execute("call-pr-update-deny", input)).rejects.toThrow(
      "Steward did not authorize pr_update.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message:
          "Update pull request https://github.com/acme/widgets/pull/42 in github.com/acme/widgets; changes: title, draft.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("confirms the exact pull request and repository before executing pr_update on a clean topic branch", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/acme/widgets/pull/42",
      title: "Updated widget title",
      draft: true,
    }

    await expect(harness.wrapped.execute("call-pr-update-allow", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-pr-update-allow", params: input }])
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message:
          "Update pull request https://github.com/acme/widgets/pull/42 in github.com/acme/widgets; changes: title, draft.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks pr_push on a clean topic branch when the exact-target confirmation is denied", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [false] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }

    await expect(harness.wrapped.execute("call-pr-push-deny", input)).rejects.toThrow(
      "Steward did not authorize pr_push.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: `Push local branch feature-widget; to github.com/acme/widgets (origin, branch feature-widget-remote).`,
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("confirms the exact branch, remote, and head ref before executing pr_push on a clean topic branch", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }

    await expect(harness.wrapped.execute("call-pr-push-allow", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-pr-push-allow", params: input }])
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: `Push local branch feature-widget; to github.com/acme/widgets (origin, branch feature-widget-remote).`,
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks pr_push on a clean topic branch when the remote head ref target cannot be resolved", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose

    await expect(harness.wrapped.execute("call-pr-push-unresolved", { op: "pr_push" })).rejects.toThrow(
      "Blocked pr_push: the exact repository and target could not be resolved.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks dirty pr_create before executor even when Steward chooses proceed", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    await Bun.write(path.join(workspace, "tracked.txt"), "initial\n")
    runGit(workspace, ["add", "tracked.txt"])
    runGit(workspace, [
      "-c", "user.name=QA",
      "-c", "user.email=qa@example.invalid",
      "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null",
      "commit", "-m", "add tracked file",
    ])
    await Bun.write(path.join(workspace, "tracked.txt"), "modified\n")
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: ["proceed"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_create", head: TOPIC_BRANCH, base: "main", title: "Dirty tree PR" }

    await expect(harness.wrapped.execute("call-dirty-block-create", input)).rejects.toThrow(
      /Blocked pr_create: repository worktree is dirty/,
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks dirty pr_push before executor even when Steward chooses proceed", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: ["proceed"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }

    await expect(harness.wrapped.execute("call-dirty-block-push", input)).rejects.toThrow(
      /Blocked pr_push: repository worktree is dirty/,
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("caps dirty path inventory at five plus overflow and preserves unrelated/unknown paths in the block reason", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    for (let i = 1; i <= 7; i++) {
      await Bun.write(path.join(workspace, `scratch-${i}.txt`), `scratch ${i}\n`)
    }
    const { ui, dialogs } = createScriptedUI({ select: ["proceed"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }

    let thrown: unknown
    try {
      await harness.wrapped.execute("call-dirty-capped", input)
    } catch (error) {
      thrown = error
    }
    expect(thrown).toBeInstanceOf(Error)
    const message = (thrown as Error).message
    expect(message).toMatch(/Blocked pr_push: repository worktree is dirty/)
    expect(message).toMatch(/7 changed\/untracked path\(s\)/)
    for (let i = 1; i <= 5; i++) {
      expect(message).toContain(`scratch-${i}.txt`)
    }
    expect(message).not.toContain("scratch-6.txt")
    expect(message).not.toContain("scratch-7.txt")
    expect(message.toLowerCase()).toContain("preserve")
    expect(message.toLowerCase()).toContain("unrelated")
    expect(message.toLowerCase()).toContain("unknown")
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks a dirty repository pr_update when Steward selects unavailable isolation", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: ["isolate"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_update", pr: "https://github.com/acme/widgets/pull/42", state: "closed" }

    await expect(harness.wrapped.execute("call-dirty-isolate", input)).rejects.toThrow(
      "Isolation is unavailable for this operation; call stopped.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(1)
    expect(dialogs[0].kind).toBe("select")
    expect(dialogs[0].options?.map(option => option.label)).toEqual(["proceed", "isolate", "stop"])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks a dirty repository pr_push unconditionally before Steward", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({})
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }

    await expect(harness.wrapped.execute("call-dirty-pr-push", input)).rejects.toThrow(
      "Blocked pr_push: repository worktree is dirty",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("allows a dirty repository pr_update when Steward proceeds and exact confirmation is accepted", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: ["proceed"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/acme/widgets/pull/42",
      title: "Updated widget title",
      draft: true,
    }

    await expect(harness.wrapped.execute("call-dirty-pr-update-proceed", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-dirty-pr-update-proceed", params: input }])
    expect(dialogs).toHaveLength(2)
    expect(dialogs[0].kind).toBe("select")
    expect(dialogs[1].kind).toBe("confirm")
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks a dirty repository pr_update when Steward selects stop", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: ["stop"], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/acme/widgets/pull/42",
      title: "Updated widget title",
      draft: true,
    }

    await expect(harness.wrapped.execute("call-dirty-pr-update-stop", input)).rejects.toThrow(
      "Steward stopped the PR operation.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(1)
    expect(dialogs[0].kind).toBe("select")
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks a dirty repository pr_update when the Steward dialog is dismissed", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    await Bun.write(path.join(workspace, "notes.txt"), "scratch\n")
    const { ui, dialogs } = createScriptedUI({ select: [undefined], confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/acme/widgets/pull/42",
      title: "Updated widget title",
      draft: true,
    }

    await expect(harness.wrapped.execute("call-dirty-pr-update-dismiss", input)).rejects.toThrow(
      "Steward stopped the PR operation.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(1)
    expect(dialogs[0].kind).toBe("select")
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("fails closed on ambiguous repository state without prompting or reaching the executor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true, true, true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose

    // 1. No conventional default branch or origin/HEAD to compare the topic branch against.
    runGit(workspace, ["branch", "-D", "main"])
    await expect(
      harness.wrapped.execute("call-ambiguous-default", { op: "pr_create", title: "No default" }),
    ).rejects.toThrow("Blocked pr_create: The repository default branch could not be determined.")

    // 2. Detached HEAD leaves the current branch unreadable.
    runGit(workspace, ["checkout", "--detach", "HEAD"])
    await expect(
      harness.wrapped.execute("call-ambiguous-detached", {
        op: "pr_update",
        pr: "https://github.com/acme/widgets/pull/42",
        title: "Detached",
      }),
    ).rejects.toThrow("Blocked pr_update: The repository root or current branch could not be read.")

    // 3. Origin does not resolve to a GitHub owner/repository (restore main so the default branch is known).
    runGit(workspace, ["checkout", TOPIC_BRANCH])
    runGit(workspace, ["branch", "main", "HEAD"])
    runGit(workspace, ["remote", "set-url", "origin", "https://example.com/not-a-github-remote"])
    await expect(harness.wrapped.execute("call-ambiguous-origin", { op: "pr_push" })).rejects.toThrow(
      "Blocked pr_push: The target GitHub repository could not be resolved from origin.",
    )

    expect(dialogs).toHaveLength(0)
    expect(harness.executed).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("fails closed on a clean non-default branch when no interactive UI is attached", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const harness = await createGuardHarness({ root, workspace })
    dispose = harness.dispose

    await expect(
      harness.wrapped.execute("call-no-ui", { op: "pr_create", head: TOPIC_BRANCH, base: "main", title: "No UI PR" }),
    ).rejects.toThrow("Blocked pr_create: an interactive Steward confirmation is unavailable.")
    expect(harness.executed).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("serializes overlapping supported PR operations for the same repository until tool_result releases the lock", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [true, true, true] })
    const { promise: firstStarted, resolve: markFirstStarted } = Promise.withResolvers<void>()
    const { promise: releaseFirst, resolve: resolveFirst } = Promise.withResolvers<void>()
    const harness = await createGuardHarness({
      root,
      workspace,
      ui,
      onExecute: async toolCallId => {
        if (toolCallId === "call-create-1") {
          markFirstStarted()
          await releaseFirst
        }
      },
    })
    dispose = harness.dispose

    const first = harness.wrapped.execute("call-create-1", {
      op: "pr_create",
      head: TOPIC_BRANCH,
      base: "main",
      title: "First PR",
    })
    await firstStarted

    // The first call is inside its executor and holds the repository lock until tool_result.
    await expect(harness.wrapped.execute("call-push-2", { op: "pr_push" })).rejects.toThrow(
      "Another supported PR operation is already running for github.com/acme/widgets; retry after it finishes.",
    )
    expect(harness.executed.map(call => call.toolCallId)).toEqual(["call-create-1"])

    resolveFirst()
    await expect(first).resolves.toEqual({ content: [{ type: "text", text: "ok" }] })

    // tool_result released the lock, so a subsequent confirmed PR operation reaches the executor.
    await expect(harness.wrapped.execute("call-push-3", { op: "pr_push" })).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed.map(call => call.toolCallId)).toEqual(["call-create-1", "call-push-3"])
    expect(dialogs.filter(dialog => dialog.kind === "confirm")).toHaveLength(3)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("releases an acquired lock through tool_execution_end when no tool_result or approval resolution occurs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [true, true] })
    const { promise: firstStarted, resolve: markFirstStarted } = Promise.withResolvers<void>()
    const { promise: releaseFirst, resolve: resolveFirst } = Promise.withResolvers<void>()
    const harness = await createGuardHarness({
      root,
      workspace,
      ui,
      onExecute: async toolCallId => {
        if (toolCallId === "call-create-1") {
          markFirstStarted()
          await releaseFirst
        }
      },
    })
    dispose = harness.dispose

    const first = harness.wrapped.execute("call-create-1", {
      op: "pr_create",
      head: TOPIC_BRANCH,
      base: "main",
      title: "First PR",
    })
    await firstStarted

    await harness.runner.emit({
      type: "tool_execution_end",
      toolCallId: "call-create-1",
      toolName: "github",
      result: { content: [{ type: "text", text: "ok" }] },
      isError: false,
    })

    // Issue the second operation BEFORE resolving/awaiting the first, so the
    // lock is only released by tool_execution_end (not by tool_result or
    // approval resolution). It must reach the executor/confirmation path.
    const second = harness.wrapped.execute("call-push-2", { op: "pr_push" })
    await expect(second).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    // The second operation reached the executor (and its confirmation dialog),
    // proving tool_execution_end released the lock while the first was pending.
    expect(harness.executed.map(call => call.toolCallId)).toContain("call-push-2")
    expect(dialogs.filter(dialog => dialog.kind === "confirm")).toHaveLength(2)

    resolveFirst()
    await expect(first).resolves.toEqual({ content: [{ type: "text", text: "ok" }] })
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("resolves a supplied pr to the exact pr-<number> branch target for pr_push", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", "branch.pr-42.pushRemote", "origin"])
    runGit(workspace, ["config", "branch.pr-42.ompPrHeadRef", "pr-42-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push", pr: "https://github.com/acme/widgets/pull/42" }

    await expect(harness.wrapped.execute("call-pr-push-pr-target", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-pr-push-pr-target", params: input }])
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: "Push local branch pr-42; to github.com/acme/widgets (origin, branch pr-42-remote); pr: \"https://github.com/acme/widgets/pull/42\".",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("blocks pr_push when a supplied pr cannot resolve to a branch target before confirmation or executor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose

    await expect(harness.wrapped.execute("call-pr-push-unresolved-pr", { op: "pr_push", pr: "not-a-pr" })).rejects.toThrow(
      "Blocked pr_push: the exact repository and target could not be resolved.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("discloses materially effectful forwarded fields when authorizing pr_create", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [false] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_create",
      repo: "acme/widgets",
      head: TOPIC_BRANCH,
      base: "main",
      title: "Add widget support",
      reviewer: ["alice"],
      assignee: "bob",
      label: ["bug", "urgent"],
      draft: true,
      body: "hello",
      fill: true,
    }

    await expect(harness.wrapped.execute("call-pr-create-fields", input)).rejects.toThrow(
      "Steward did not authorize pr_create.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message:
          'Create a pull request in acme/widgets; from feature-widget into main; title: Add widget support; fill: true; draft: true; body: supplied (5 chars) "hello"; reviewer: alice; assignee: bob; label: bug, urgent.',
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("discloses forceWithLease when authorizing pr_push", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
    runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [false] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push", forceWithLease: true }

    await expect(harness.wrapped.execute("call-pr-push-force", input)).rejects.toThrow(
      "Steward did not authorize pr_push.",
    )
    expect(harness.executed).toHaveLength(0)
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message: "Push local branch feature-widget; to github.com/acme/widgets (origin, branch feature-widget-remote); forceWithLease: true.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("does not treat the legal branch name constructor as a default branch", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    runGit(workspace, ["checkout", "-b", "constructor"])
    runGit(workspace, ["config", "branch.constructor.pushRemote", "origin"])
    runGit(workspace, ["config", "branch.constructor.ompPrHeadRef", "constructor-remote"])
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = { op: "pr_push" }
    await expect(harness.wrapped.execute("call-constructor-branch", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(dialogs).toHaveLength(1)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

test("does not trigger guard confirmation for the unsupported operation name constructor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({})
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    await expect(harness.wrapped.execute("call-constructor-op", { op: "constructor" })).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-constructor-op", params: { op: "constructor" } }])
    expect(dialogs).toHaveLength(0)
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

for (const pr of ["http://github.com/acme/widgets/pull/42", "acme/widgets/pull/42", "https://github.com/acme/widgets/pull/42?x=1"]) {
  test(`blocks malformed PR form ${pr} for pr_push`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
    let dispose = () => {}
    try {
      const workspace = await setupTopicRepository(root)
      runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.pushRemote`, "origin"])
      runGit(workspace, ["config", `branch.${TOPIC_BRANCH}.ompPrHeadRef`, "feature-widget-remote"])
      runGit(workspace, ["config", "branch.pr-42.pushRemote", "origin"])
      runGit(workspace, ["config", "branch.pr-42.ompPrHeadRef", "pr-42-remote"])
      const { ui, dialogs } = createScriptedUI({ confirm: [true] })
      const harness = await createGuardHarness({ root, workspace, ui })
      dispose = harness.dispose
      await expect(harness.wrapped.execute("call-malformed-pr", { op: "pr_push", pr })).rejects.toThrow(
        "Blocked pr_push: the exact repository and target could not be resolved.",
      )
      expect(harness.executed).toHaveLength(0)
      expect(dialogs).toHaveLength(0)
    } finally {
      dispose()
      await rm(root, { recursive: true, force: true })
    }
  })
}

test("authorizes pr_update for a valid external PR URL, naming its parsed repository", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui, dialogs } = createScriptedUI({ confirm: [true] })
    const harness = await createGuardHarness({ root, workspace, ui })
    dispose = harness.dispose
    const input = {
      op: "pr_update",
      pr: "https://github.com/other/widgets/pull/42",
    }
    await expect(harness.wrapped.execute("call-pr-update-external", input)).resolves.toEqual({
      content: [{ type: "text", text: "ok" }],
    })
    expect(harness.executed).toEqual([{ toolCallId: "call-pr-update-external", params: input }])
    expect(dialogs).toEqual([
      {
        kind: "confirm",
        title: "BMAD Steward: authorize remote PR operation",
        message:
          "Update pull request https://github.com/other/widgets/pull/42 in github.com/other/widgets; changes: unspecified changes.",
      },
    ])
  } finally {
    dispose()
    await rm(root, { recursive: true, force: true })
  }
})

for (const pr of ["http://github.com/other/widgets/pull/42", "https://github.com/other/widgets/pull/42?x=1"]) {
  test(`blocks malformed PR URL form ${pr} for pr_update`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
    let dispose = () => {}
    try {
      const workspace = await setupTopicRepository(root)
      const { ui, dialogs } = createScriptedUI({ confirm: [true] })
      const harness = await createGuardHarness({ root, workspace, ui })
      dispose = harness.dispose
      await expect(
        harness.wrapped.execute("call-malformed-pr-update", {
          op: "pr_update",
          pr,
        }),
      ).rejects.toThrow("Blocked pr_update: the exact repository and target could not be resolved.")
      expect(harness.executed).toHaveLength(0)
      expect(dialogs).toHaveLength(0)
    } finally {
      dispose()
      await rm(root, { recursive: true, force: true })
    }
  })
}



test("BMAD task-agent guard blocks task tool_call via ExtensionToolWrapper when persona skill missing", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "bmad-git-guard-"))
  const previousAgentDir = getAgentDir()
  setAgentDir(path.join(root, "agent-isolated-missing"))
  let dispose = () => {}
  try {
    const workspace = await setupTopicRepository(root)
    const { ui } = createScriptedUI({})
    const harness = await createGuardHarness({
      root,
      workspace,
      ui,
      toolName: "task",
      parameters: Type.Object({ agent: Type.String(), task: Type.String() }),
    })
    dispose = harness.dispose
    await expect(
      harness.wrapped.execute("call-bmad-guard", { agent: "bmad-qa", task: "hi" }),
    ).rejects.toThrow("BMAD task wrapper blocked")
    expect(harness.executed).toHaveLength(0)
  } finally {
    dispose()
    setAgentDir(previousAgentDir)
    await rm(root, { recursive: true, force: true })
  }
})
