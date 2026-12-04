import { afterEach, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { installBmadSkillsFromSource, registerBmadProfileCommands, removeBmadSkills } from "../agent/bmad-skills.ts"

const skillSources = [
  ["bmad-advanced-elicitation", "core-tools"],
  ["bmad-agent-analyst", "method"],
  ["bmad-agent-architect", "method"],
  ["bmad-agent-dev", "method"],
  ["bmad-agent-pm", "method"],
  ["bmad-agent-po", "method"],
  ["bmad-agent-ux-designer", "method"],
  ["bmad-brainstorming", "core-tools"],
  ["bmad-build-auto", "method"],
  ["bmad-build", "method"],
  ["bmad-code-review", "method"],
  ["bmad-customize", "core-tools"],
  ["bmad-deep-recon", "core-tools"],
  ["bmad-facilitate", "core-tools"],
  ["bmad-forge-idea", "core-tools"],
  ["bmad-ingest", "core-tools"],
  ["bmad-party-mode", "core-tools"],
  ["bmad-project-context", "method"],
  ["bmad-qa-generate-e2e-tests", "method"],
  ["bmad-retrospective", "method"],
  ["bmad-review", "core-tools"],
  ["bmad-shard-pro", "core-tools"],
  ["bmad-walkthrough", "method"],
  ["bmad", "core-tools"],
  ["bmod-core-tools", "core-tools"],
  ["bmod-method", "method"],
] as const

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

async function makeSource(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "bmad-source-test-"))
  tempDirs.push(root)
  for (const [name, group] of skillSources) {
    const dir = path.join(root, "skills", group, name)
    await mkdir(path.join(dir, "references"), { recursive: true })
    await writeFile(path.join(dir, "SKILL.md"), `---\nname: ${name}\n---\n`)
    await writeFile(path.join(dir, "references", "guide.md"), `reference for ${name}\n`)
  }
  await writeFile(path.join(root, "LICENSE"), "upstream license\n")
  return root
}

async function makeAgentDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "bmad-agent-test-"))
  tempDirs.push(dir)
  return dir
}

test("installs only managed BMAD skills under the supplied profile directory", async () => {
  const source = await makeSource()
  const agentDir = await makeAgentDir()
  const personalSkill = path.join(agentDir, "skills", "my-skill")
  await mkdir(personalSkill, { recursive: true })
  await writeFile(path.join(personalSkill, "SKILL.md"), "user-owned\n")

  await installBmadSkillsFromSource(agentDir, source, "v7.2.0", "test-commit")

  const installed = await readdir(path.join(agentDir, "skills"))
  expect(installed).toContain("bmad-agent-dev")
  expect(installed).toContain("LICENSE-BMAD-METHOD")
  expect(installed).toContain("my-skill")
  expect(installed.filter(name => name !== "my-skill")).toHaveLength(27)
  expect(await readFile(path.join(agentDir, "skills", "bmad-agent-dev", "references", "guide.md"), "utf8"))
    .toBe("reference for bmad-agent-dev\n")
  expect(JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8")).entries)
    .toHaveProperty("bmad-agent-dev")
  expect(JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8")))
    .toMatchObject({ schemaVersion: 2, sourceTag: "v7.2.0", sourceCommit: "test-commit" })
})

test("updates unchanged managed skills and removes the refreshed bundle", async () => {
  const source = await makeSource()
  const agentDir = await makeAgentDir()
  const sourceSkill = path.join(source, "skills", "method", "bmad-agent-dev", "SKILL.md")
  const installedSkill = path.join(agentDir, "skills", "bmad-agent-dev", "SKILL.md")

  await installBmadSkillsFromSource(agentDir, source, "v7.2.0", "test-commit")
  await writeFile(sourceSkill, "---\nname: bmad-agent-dev\nversion: updated\n---\n")
  await installBmadSkillsFromSource(agentDir, source, "v7.3.0", "test-commit-next")

  expect(await readFile(installedSkill, "utf8")).toContain("version: updated")
  const result = await removeBmadSkills(agentDir)
  expect(result.removed).toContain("bmad-agent-dev")
  expect(existsSync(path.join(agentDir, "skills"))).toBe(false)
})

test("rejects an incomplete source without changing the existing profile bundle", async () => {
  const source = await makeSource()
  const agentDir = await makeAgentDir()
  const installedSkill = path.join(agentDir, "skills", "bmad-agent-dev", "SKILL.md")

  await installBmadSkillsFromSource(agentDir, source, "v7.2.0", "test-commit")
  const original = await readFile(installedSkill, "utf8")
  await rm(path.join(source, "skills", "method", "bmad-agent-dev"), { recursive: true })

  await expect(installBmadSkillsFromSource(agentDir, source, "v7.3.0", "test-commit-next")).rejects.toThrow()
  expect(await readFile(installedSkill, "utf8")).toBe(original)
})

test("refuses to overwrite unmanaged collisions and preserves modified skills on removal", async () => {
  const source = await makeSource()
  const agentDir = await makeAgentDir()
  const collision = path.join(agentDir, "skills", "bmad-agent-dev")
  await mkdir(collision, { recursive: true })
  await writeFile(path.join(collision, "SKILL.md"), "user-owned collision\n")

  await expect(installBmadSkillsFromSource(agentDir, source, "v7.2.0", "test-commit")).rejects.toThrow("unmanaged profile skill")
  expect(await readFile(path.join(collision, "SKILL.md"), "utf8")).toBe("user-owned collision\n")

  await rm(collision, { recursive: true })
  await installBmadSkillsFromSource(agentDir, source, "v7.2.0", "test-commit")
  await writeFile(path.join(collision, "SKILL.md"), "user edits\n")
  const result = await removeBmadSkills(agentDir)

  expect(result.preserved).toContain("bmad-agent-dev")
  expect(await readFile(path.join(collision, "SKILL.md"), "utf8")).toBe("user edits\n")
  expect(await readdir(path.join(agentDir, "skills"))).toEqual(["bmad-agent-dev"])
})

test("installs the exact BMAD release tag explicitly selected by the user", async () => {
  const source = await makeSource()
  const agentDir = await makeAgentDir()
  const commands = new Map<string, unknown>()
  const messages: string[] = []
  let downloadedTag = ""
  registerBmadProfileCommands({
    registerCommand(name, command) {
      commands.set(name, command)
    },
  }, async () => agentDir, {
    listReleases: async () => [{
      tag: "v7.2.0",
      name: "v7.2.0",
      prerelease: false,
      publishedAt: "",
      url: "",
      body: "",
    }],
    downloadSource: async tag => {
      downloadedTag = tag
      return {
        root: source,
        tag,
        commit: "a".repeat(40),
        cleanup: async () => {},
      }
    },
  })

  const command = commands.get("omp:bmad") as {
    handler(args: string, context: {
      agent: { kind: string }
      ui: { notify(message: string, level: string): void }
    }): Promise<void>
  }
  await command.handler("install v7.2.0", {
    agent: { kind: "main" },
    ui: { notify(message) { messages.push(message) } },
  })

  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-skills-manifest.json"), "utf8"))
  expect(downloadedTag).toBe("v7.2.0")
  expect(manifest).toMatchObject({ sourceTag: "v7.2.0", sourceCommit: "a".repeat(40) })
  expect(messages[0]).toContain("Restart OMP to load the skills")
})
