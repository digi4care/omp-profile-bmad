import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { BMAD_REPOSITORY, type BmadModuleSource } from "../agent/extensions/bmad-manager/domain/module-source.ts"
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

async function commandFor(agentDir: string, dependencies: BmadModuleManagerDependencies = fakeDependencies()) {
  const commands = new Map<string, { handler(args: string, context: never): Promise<void> }>()
  registerBmadCommand({
    registerCommand(name, command) {
      commands.set(name, command)
    },
  }, async () => agentDir, new BmadModuleManager(dependencies))
  const command = commands.get("omp:bmad")
  if (!command) throw new Error("BMAD command was not registered")
  const messages: { message: string; level: string }[] = []
  const invoke = async (args: string) => command.handler(args, {
    agent: { kind: "main" },
    ui: { notify(message: string, level: string) { messages.push({ message, level }) } },
  } as never)
  return { invoke, messages }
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
  const { invoke } = await commandFor(agentDir, fakeDependencies(() => latest))

  await invoke("install method")
  await invoke("install creative")
  latest = "v2.0.0"
  await invoke("update method")

  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(manifest.modules["bmad-code-org/bmad-method/skills/method"].tag).toBe("v2.0.0")
  expect(manifest.modules["bmad-code-org/bmad-method/skills/creative"].tag).toBe("v1.0.0")
  expect(await readFile(path.join(agentDir, "skills", "skill-method", "SKILL.md"), "utf8")).toContain("Source v2.0.0")
  expect(await readFile(path.join(agentDir, "skills", "skill-creative", "SKILL.md"), "utf8")).toContain("Source v1.0.0")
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

test("rejects a differing unmanaged collision before writing any module files", async () => {
  const agentDir = await makeAgentDir()
  const collision = path.join(agentDir, "skills", "skill-method")
  await mkdir(collision, { recursive: true })
  await writeFile(path.join(collision, "SKILL.md"), "user-owned content\n")
  const { invoke, messages } = await commandFor(agentDir)

  await invoke("install method")

  expect(messages.at(-1)?.message).toContain("Refusing to overwrite an unmanaged profile skill: skill-method")
  expect(await readFile(path.join(collision, "SKILL.md"), "utf8")).toBe("user-owned content\n")
  expect(existsSync(path.join(agentDir, "skills", "shared-core-skill"))).toBe(false)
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
