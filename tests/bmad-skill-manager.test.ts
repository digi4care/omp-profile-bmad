import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { BMAD_REPOSITORY, type BmadModuleSource } from "../agent/extensions/bmad-manager/domain/module-source.ts"
import { BmadModuleSource as BmadModuleSourceCtor } from "../agent/extensions/bmad-manager/domain/module-source.ts"
import {
  BmadModuleManager,
  type BmadModuleManagerDependencies,
} from "../agent/extensions/bmad-manager/application/bmad-module-manager.ts"
import { registerBmadCommand } from "../agent/extensions/bmad-manager/commands/bmad.ts"

const tempDirs: string[] = []
const versionCommit = (version: string) => version === "v2.0.0" ? "2".repeat(40) : "1".repeat(40)
const skillContent = (name: string, version: string) =>
  `---\nname: ${name}\ndescription: Fixture skill ${name}\n---\n\nSource ${version}\n`

async function makeAgentDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "bmad-agent-test-"))
  tempDirs.push(dir)
  return dir
}

function skillName(source: BmadModuleSource): string {
  return `skill-${source.sourcePath.split("/").at(-1) || source.repository.split("/").at(-1)}`
}

async function writeSkill(directory: string, name: string, version: string): Promise<void> {
  const skillDir = path.join(directory, name)
  await mkdir(path.join(skillDir, "references"), { recursive: true })
  await writeFile(path.join(skillDir, "SKILL.md"), skillContent(name, version))
  await writeFile(path.join(skillDir, "references", "details.md"), `reference ${name} ${version}\n`)
}

function fakeDependencies(getLatest: () => string = () => "v2.0.0"): BmadModuleManagerDependencies {
  return {
    listTags: async () => {
      const latest = getLatest()
      const older = latest === "v2.0.0" ? "v1.0.0" : "v0.9.0"
      return [
        { tag: latest, commit: versionCommit(latest) },
        { tag: older, commit: versionCommit(older) },
        { tag: `${latest}-rc.1`, commit: "c".repeat(40) },
      ]
    },
    runInstaller: async (directory, sources, moduleTags, coreTag) => {
      const skillsRoot = path.join(directory, ".agents", "skills")
      await mkdir(skillsRoot, { recursive: true })
      const rows = [
        {
          name: "shared-core-skill",
          source: BMAD_REPOSITORY,
          commit: coreTag.commit,
          skillPath: "skills/core-tools/shared-core-skill/SKILL.md",
          version: coreTag.tag,
        },
        ...sources.map((source, index) => ({
          name: skillName(source),
          source: source.repository,
          commit: moduleTags[index].commit,
          skillPath: source.sourcePath
            ? `${source.sourcePath}/${skillName(source)}/SKILL.md`
            : `${skillName(source)}/SKILL.md`,
          version: moduleTags[index].tag,
        })),
      ]
      const lockSkills: Record<string, unknown> = {}
      for (const row of rows) {
        await writeSkill(skillsRoot, row.name, row.version)
        lockSkills[row.name] = {
          source: row.source,
          commit: row.commit,
          skillPath: row.skillPath,
          computedHash: "fixture",
        }
      }
      await writeFile(path.join(directory, "skills-lock.json"), JSON.stringify({ version: 2, skills: lockSkills }))
    },
  }
}

async function commandFor(
  agentDir: string,
  dependencies: BmadModuleManagerDependencies = fakeDependencies(),
  manager: BmadModuleManager = new BmadModuleManager(dependencies),
) {
  const commands = new Map<string, { handler(args: string, context: never): Promise<void> }>()
  registerBmadCommand({
    registerCommand(name, command) {
      commands.set(name, command)
    },
  }, async () => agentDir, manager)
  const command = commands.get("omp:bmad")
  if (!command) throw new Error("BMAD command was not registered")
  const messages: { message: string; level: string }[] = []
  const evaluations: { promptText: string; tools: boolean; maxTokens: number; maxContextBytes: number }[] = []
  const invoke = async (
    args: string,
    evaluator?: (options: (typeof evaluations)[number]) => Promise<{ replyText: string }>,
  ) => command.handler(args, {
    agent: { kind: "main" },
    ui: { notify(message: string, level: string) { messages.push({ message, level }) } },
    ...(evaluator
      ? {
          runEphemeralTurn: async (options: (typeof evaluations)[number]) => {
            evaluations.push(options)
            return evaluator(options)
          },
        }
      : {}),
  } as never)
  return { invoke, messages, evaluations }
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

test("installs skills discovered by the official installer into the active profile only", async () => {
  const agentDir = await makeAgentDir()
  const { invoke } = await commandFor(agentDir)

  await invoke("install method")

  const skillsDir = path.join(agentDir, "skills")
  expect((await readdir(skillsDir)).sort()).toEqual(["shared-core-skill", "skill-method"])
  expect(await readFile(path.join(skillsDir, "skill-method", "references", "details.md"), "utf8"))
    .toBe("reference skill-method v2.0.0\n")
  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest).toMatchObject({ schemaVersion: 3, coreTag: "v2.0.0" })
  expect(Object.values(manifest.modules).map((module: { selector: string }) => module.selector)).toEqual(["method"])
  expect(existsSync(path.join(agentDir, ".agents"))).toBe(false)
  expect((await readdir(agentDir)).filter(name => name.startsWith(".bmad-skills-stage-"))).toEqual([])
})

test("announces module work before waiting on the installer", async () => {
  const agentDir = await makeAgentDir()
  const { promise: started, resolve: signalStarted } = Promise.withResolvers<void>()
  const { promise: installResult, resolve: finishInstall } =
    Promise.withResolvers<{ installed: string[]; updated: string[] }>()
  const manager = {
    install: async () => {
      signalStarted()
      return installResult
    },
  } as unknown as BmadModuleManager
  const { invoke, messages } = await commandFor(agentDir, fakeDependencies(), manager)

  const pending = invoke("install creative")
  await started

  expect(messages).toHaveLength(1)
  expect(messages[0]?.level).toBe("info")
  expect(messages[0]?.message).toContain("Installing BMAD modules (creative)")
  expect(messages[0]?.message).toContain("staging the official installer")

  finishInstall({ installed: ["creative"], updated: [] })
  await pending
  expect(messages[1]?.message).toContain("installed in the active OMP profile")
  expect(messages[1]?.message).toContain("_bmad/")
  expect(messages[1]?.message).toContain("bmad setup")
})

test("accepts arbitrary GitHub module paths and installs modules independently", async () => {
  const agentDir = await makeAgentDir()
  const { invoke } = await commandFor(agentDir)

  await invoke("install owner/repo/skills/custom-module")

  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(Object.values(manifest.modules).map((module: { selector: string }) => module.selector))
    .toEqual(["owner/repo/skills/custom-module"])
  expect(await readFile(path.join(agentDir, "skills", "skill-custom-module", "SKILL.md"), "utf8"))
    .toContain("Source v2.0.0")
})

test("shares installer dependencies and removes only skills no remaining module owns", async () => {
  const agentDir = await makeAgentDir()
  const dependencies = fakeDependencies()
  let installerRuns = 0
  const runInstaller = dependencies.runInstaller!
  dependencies.runInstaller = async (...args) => {
    installerRuns += 1
    await runInstaller(...args)
  }
  const { invoke } = await commandFor(agentDir, dependencies)

  await invoke("install -m method,creative")
  expect(installerRuns).toBe(1)

  let manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest.entries["shared-core-skill"].owners).toEqual([
    "bmad-code-org/bmad-method/skills/creative",
    "bmad-code-org/bmad-method/skills/method",
  ])
  await invoke("remove method")

  expect(existsSync(path.join(agentDir, "skills", "skill-method"))).toBe(false)
  expect(existsSync(path.join(agentDir, "skills", "shared-core-skill"))).toBe(true)
  expect(existsSync(path.join(agentDir, "skills", "skill-creative"))).toBe(true)
  manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(Object.values(manifest.modules).map((module: { selector: string }) => module.selector)).toEqual(["creative"])
  expect((await readdir(agentDir)).filter(name => name.startsWith(".bmad-skills-stage-"))).toEqual([])
})

test("updates a selected module to its latest stable tag without changing other modules", async () => {
  const agentDir = await makeAgentDir()
  let latest = "v1.0.0"
  const { invoke, messages } = await commandFor(agentDir, fakeDependencies(() => latest))

  await invoke("install method")
  await invoke("install creative")
  latest = "v2.0.0"
  await invoke("update method")
  expect(messages.some(message => message.message.includes("updated in the active OMP profile") && message.message.includes("_bmad/") && message.message.includes("bmad setup"))).toBe(true)

  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest.modules["bmad-code-org/bmad-method/skills/method"].tag).toBe("v2.0.0")
  expect(manifest.modules["bmad-code-org/bmad-method/skills/creative"].tag).toBe("v1.0.0")
  expect(await readFile(path.join(agentDir, "skills", "skill-method", "SKILL.md"), "utf8")).toContain("Source v2.0.0")
  expect(await readFile(path.join(agentDir, "skills", "skill-creative", "SKILL.md"), "utf8")).toContain("Source v1.0.0")
})

test("runs a bounded read-only model review after a changed BMAD module update", async () => {
  const agentDir = await makeAgentDir()
  let latest = "v1.0.0"
  const dependencies = fakeDependencies(() => latest)
  const { invoke, messages, evaluations } = await commandFor(agentDir, dependencies)
  await invoke("install method")

  latest = "v2.0.0"
  await invoke("update method", async () => ({ replyText: "PASS: the changed instructions preserve the routing scenarios." }))

  expect(evaluations).toHaveLength(1)
  expect(evaluations[0]).toMatchObject({
    tools: false,
    maxTokens: 2048,
    maxContextBytes: 1_048_576,
  })
  expect(evaluations[0]?.promptText).toContain("Source v2.0.0")
  expect(evaluations[0]?.promptText).toContain("reference skill-method v2.0.0")
  expect(evaluations[0]?.promptText).toContain("ordinary chat")
  expect(evaluations[0]?.promptText).toContain("project BMAD approval or project state")
  expect(messages.at(-1)?.message).toContain("BMAD update instruction review")
  expect(messages.at(-1)?.message).toContain("PASS:")

  await invoke("update method", async () => ({ replyText: "Unexpected review" }))
  expect(evaluations).toHaveLength(1)
})

test("reports an unavailable update review without implying it passed", async () => {
  const agentDir = await makeAgentDir()
  let latest = "v1.0.0"
  const { invoke, messages } = await commandFor(agentDir, fakeDependencies(() => latest))
  await invoke("install method")
  latest = "v2.0.0"

  await invoke("update method")

  expect(messages.at(-1)?.level).toBe("warning")
  expect(messages.at(-1)?.message).toContain("no review was run")
  expect(messages.at(-1)?.message).not.toContain("passed")
})

test("preserves an identical unmanaged skill as borrowed content", async () => {
  const agentDir = await makeAgentDir()
  const userSkill = path.join(agentDir, "skills", "skill-method")
  await writeSkill(path.join(agentDir, "skills"), "skill-method", "v2.0.0")
  const { invoke } = await commandFor(agentDir)

  await invoke("install method")

  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest.entries["skill-method"]).toMatchObject({ owned: false })
  await invoke("remove method")
  expect(existsSync(userSkill)).toBe(true)
  expect(await readFile(path.join(userSkill, "SKILL.md"), "utf8")).toContain("Source v2.0.0")
})

test("reports all unmanaged collisions before writing any module files", async () => {
  const agentDir = await makeAgentDir()
  const collisions = ["shared-core-skill", "skill-method"]
  for (const name of collisions) {
    const collision = path.join(agentDir, "skills", name)
    await mkdir(collision, { recursive: true })
    await writeFile(path.join(collision, "SKILL.md"), `user-owned ${name}\n`)
  }
  const { invoke, messages } = await commandFor(agentDir)

  await invoke("install method")

  const message = messages.at(-1)?.message ?? ""
  expect(message.toLowerCase()).toContain("unmanaged profile skill")
  expect(message).toContain("Move or back up")
  expect(message).toContain("clean OMP profile")
  for (const name of collisions) {
    expect(message).toContain(`skills/${name}`)
    expect(await readFile(path.join(agentDir, "skills", name, "SKILL.md"), "utf8"))
      .toBe(`user-owned ${name}\n`)
  }
  expect(existsSync(path.join(agentDir, ".bmad-skills-manifest.json"))).toBe(false)
  expect((await readdir(agentDir)).filter(name => name.startsWith(".bmad-skills-stage-"))).toEqual([])
})

test("preserves user-modified managed skills on remove and records their ownership state", async () => {
  const agentDir = await makeAgentDir()
  const { invoke } = await commandFor(agentDir)
  await invoke("install method")
  const ownedSkill = path.join(agentDir, "skills", "skill-method", "SKILL.md")
  await writeFile(ownedSkill, "user edit\n")

  await invoke("remove method")

  expect(await readFile(ownedSkill, "utf8")).toBe("user edit\n")
  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest.modules).toEqual({})
  expect(manifest.entries["skill-method"].owners).toEqual([])
  expect(existsSync(path.join(agentDir, "skills", "shared-core-skill"))).toBe(false)
})

test("migrates and removes the previous manifest without losing legacy ownership", async () => {
  const agentDir = await makeAgentDir()
  const legacy = path.join(agentDir, "skills", "legacy-owned-skill")
  await writeSkill(path.join(agentDir, "skills"), "legacy-owned-skill", "v1.0.0")
  const hash = createHash("sha256")
  hash.update(`D\0\0`)
  hash.update("F\0SKILL.md\0")
  hash.update(await readFile(path.join(legacy, "SKILL.md")))
  hash.update("D\0references\0")
  hash.update("F\0references/details.md\0")
  hash.update(await readFile(path.join(legacy, "references", "details.md")))
  await writeFile(path.join(agentDir, ".bmad-skills-manifest.json"), JSON.stringify({
    schemaVersion: 2,
    sourceTag: "v1.0.0",
    sourceCommit: versionCommit("v1.0.0"),
    entries: { "legacy-owned-skill": hash.digest("hex") },
  }))
  const { invoke } = await commandFor(agentDir)

  await invoke("remove")

  expect(existsSync(legacy)).toBe(false)
  expect(existsSync(path.join(agentDir, ".bmad-skills-manifest.json"))).toBe(false)
  expect(existsSync(path.join(agentDir, "skills"))).toBe(false)
})

test("rejects malformed or unsupported module sources before invoking the installer", async () => {
  const agentDir = await makeAgentDir()
  let invoked = false
  const dependencies = fakeDependencies()
  dependencies.runInstaller = async () => { invoked = true }
  const { invoke, messages } = await commandFor(agentDir, dependencies)

  await invoke("install ../outside")

  expect(invoked).toBe(false)
  expect(messages.at(-1)?.level).toBe("error")
  expect(messages.at(-1)?.message).toContain("Use a BMAD module code or GitHub source")
})
test("explains the BMAD module manager behavior", async () => {
  const agentDir = await makeAgentDir()
  const { invoke, messages } = await commandFor(agentDir)

  await invoke("help")

  const message = messages.at(-1)?.message ?? ""
  expect(messages.at(-1)?.level).toBe("info")
  expect(message).toContain("active OMP profile")
  expect(message).toContain("temporary staging")
  expect(message.toLowerCase()).toContain("unmanaged")
  expect(message).toContain("owner/repo[/path]")
  expect(message.toLowerCase()).toContain("restart omp")
  expect(message).toContain("normal project work in chat")
  expect(message).toContain("does not start project workflows")
  expect(message).toContain("native BMAD-aware OMP Advisor")
  expect(message).toContain("/advisor status")
  expect(message).toContain("remove")
  expect(message).toContain("_bmad/")
  expect(message).toContain("bmad setup")
  expect(message).toContain("per-project")
})
test("lists current BMAD modules without imposing a selector allowlist", async () => {
  const agentDir = await makeAgentDir()
  const { invoke, messages } = await commandFor(agentDir)

  await invoke("modules")

  const message = messages.at(-1)?.message ?? ""
  expect(messages.at(-1)?.level).toBe("info")
  expect(message).toContain("Core Tools")
  expect(message).toContain("method")
  expect(message).toContain("Toolsmith")
  expect(message).toContain("Founder")
  expect(message).toContain("Creative")
  expect(message).toContain("Test Architect (TEA)")
  expect(message).toContain("bmad-code-org/bmad-method-test-architecture-enterprise/skills")
  expect(message).toContain("/omp:bmad install creative bmad-code-org/bmad-method-test-architecture-enterprise/skills")
  expect(message).toContain("Game Dev Studio (GDS)")
  expect(message).toContain("v6.12")
  expect(message.toLowerCase()).toContain("not an allowlist")
})


test("TEA tracked pin resolves to v4.10.3 through injected no-network seam while unpinned resolves latest", async () => {
  const agentDir = await makeAgentDir()
  const teaSelector = "bmad-code-org/bmad-method-test-architecture-enterprise/skills"
  const teaSource = BmadModuleSourceCtor.parse(teaSelector)
  expect(teaSource.pinnedRef).toEqual({
    tag: "v4.10.3",
    commit: "c54253c304c812c7e6ac8a313378a526b019c73d",
  })

  const recordedTags: { source: string; tag: string; commit: string }[] = []
  const base = fakeDependencies(() => "v2.0.0")
  const deps: BmadModuleManagerDependencies = {
    ...base,
    runInstaller: async (directory, sources, moduleTags, coreTag) => {
      for (let i = 0; i < sources.length; i++) {
        recordedTags.push({ source: sources[i].key, tag: moduleTags[i].tag, commit: moduleTags[i].commit })
      }
      return base.runInstaller!(directory, sources, moduleTags, coreTag)
    },
  }
  const manager = new BmadModuleManager(deps)
  const unpinnedSource = BmadModuleSourceCtor.parse("owner/repo/other")
  await manager.install(agentDir, [teaSource, unpinnedSource])
  const teaRecord = recordedTags.find(r => r.source === teaSource.key)
  const unpinnedRecord = recordedTags.find(r => r.source === unpinnedSource.key)
  expect(teaRecord).toEqual({
    source: teaSource.key,
    tag: "v4.10.3",
    commit: "c54253c304c812c7e6ac8a313378a526b019c73d",
  })
  expect(unpinnedRecord?.tag).toBe("v2.0.0")
})
