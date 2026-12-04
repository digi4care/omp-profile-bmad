import { createHash } from "node:crypto"
import { execFile } from "node:child_process"
import { copyFile, cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const SOURCE_REPOSITORY = "https://github.com/bmad-code-org/BMAD-METHOD.git"
export const BMAD_SOURCE_COMMIT = "d3861524fe06d70d3acfe28e993b6671f50ee022"
const MANIFEST_NAME = ".bmad-skills-manifest.json"
const MANIFEST_VERSION = 1

const SKILL_SOURCES = [
  ["bmad-advanced-elicitation", "skills/core-tools/bmad-advanced-elicitation"],
  ["bmad-agent-analyst", "skills/method/bmad-agent-analyst"],
  ["bmad-agent-architect", "skills/method/bmad-agent-architect"],
  ["bmad-agent-dev", "skills/method/bmad-agent-dev"],
  ["bmad-agent-pm", "skills/method/bmad-agent-pm"],
  ["bmad-agent-po", "skills/method/bmad-agent-po"],
  ["bmad-agent-ux-designer", "skills/method/bmad-agent-ux-designer"],
  ["bmad-brainstorming", "skills/core-tools/bmad-brainstorming"],
  ["bmad-build-auto", "skills/method/bmad-build-auto"],
  ["bmad-build", "skills/method/bmad-build"],
  ["bmad-code-review", "skills/method/bmad-code-review"],
  ["bmad-customize", "skills/core-tools/bmad-customize"],
  ["bmad-deep-recon", "skills/core-tools/bmad-deep-recon"],
  ["bmad-facilitate", "skills/core-tools/bmad-facilitate"],
  ["bmad-forge-idea", "skills/core-tools/bmad-forge-idea"],
  ["bmad-ingest", "skills/core-tools/bmad-ingest"],
  ["bmad-party-mode", "skills/core-tools/bmad-party-mode"],
  ["bmad-project-context", "skills/method/bmad-project-context"],
  ["bmad-qa-generate-e2e-tests", "skills/method/bmad-qa-generate-e2e-tests"],
  ["bmad-retrospective", "skills/method/bmad-retrospective"],
  ["bmad-review", "skills/core-tools/bmad-review"],
  ["bmad-shard-pro", "skills/core-tools/bmad-shard-pro"],
  ["bmad-walkthrough", "skills/method/bmad-walkthrough"],
  ["bmad", "skills/core-tools/bmad"],
  ["bmod-core-tools", "skills/core-tools/bmod-core-tools"],
  ["bmod-method", "skills/method/bmod-method"],
] as const

const SKILL_NAMES = SKILL_SOURCES.map(([name]) => name)
const MANAGED_NAMES = [...SKILL_NAMES, "LICENSE-BMAD-METHOD"]
const SOURCE_DIRECTORIES = [...new Set(SKILL_SOURCES.map(([, source]) => source))]

export type DownloadedBmadSource = {
  root: string
  cleanup(): Promise<void>
}

type Manifest = {
  schemaVersion: 1
  sourceCommit: string
  entries: Record<string, string>
}

type CommandContext = {
  agent: { kind: string }
  ui: { notify(message: string, level: "info" | "warning" | "error"): void }
}

type CommandRegistrar = {
  registerCommand(
    name: string,
    command: {
      description: string
      handler(args: string, context: CommandContext): Promise<void>
    },
  ): void
}

async function runGit(args: string[], cwd?: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120_000,
  })
  return stdout.trim()
}

export async function downloadPinnedBmadSource(): Promise<DownloadedBmadSource> {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "omp-bmad-skills-"))
  const checkout = path.join(tempRoot, "source")

  try {
    await runGit([
      "clone",
      "--filter=blob:none",
      "--depth",
      "1",
      "--branch",
      "v7.1.0",
      "--no-checkout",
      SOURCE_REPOSITORY,
      checkout,
    ])
    const commit = await runGit(["-C", checkout, "rev-parse", "refs/tags/v7.1.0^{commit}"])
    if (commit !== BMAD_SOURCE_COMMIT) {
      throw new Error(`BMAD v7.1.0 resolved to unexpected commit ${commit}`)
    }

    await runGit(["-C", checkout, "sparse-checkout", "init", "--cone"])
    await runGit(["-C", checkout, "sparse-checkout", "set", ...SOURCE_DIRECTORIES])
    await runGit(["-C", checkout, "switch", "--detach", BMAD_SOURCE_COMMIT])

    return {
      root: checkout,
      cleanup: () => rm(tempRoot, { recursive: true, force: true }),
    }
  } catch (error) {
    await rm(tempRoot, { recursive: true, force: true })
    throw error
  }
}

async function hashPath(target: string): Promise<string> {
  const hash = createHash("sha256")
  const rootStat = await lstat(target)
  if (rootStat.isSymbolicLink()) throw new Error(`Refusing symlink: ${target}`)

  async function visit(current: string, relative: string): Promise<void> {
    const stat = await lstat(current)
    if (stat.isSymbolicLink()) throw new Error(`Refusing symlink: ${current}`)
    if (stat.isDirectory()) {
      hash.update(`D\0${relative}\0`)
      const names = (await readdir(current)).sort()
      for (const name of names) {
        const childRelative = relative ? path.join(relative, name) : name
        await visit(path.join(current, name), childRelative)
      }
      return
    }
    if (!stat.isFile()) throw new Error(`Refusing non-file entry: ${current}`)
    hash.update(`F\0${relative}\0`)
    hash.update(await readFile(current))
  }

  await visit(target, "")
  return hash.digest("hex")
}

async function exists(target: string): Promise<boolean> {
  try {
    await lstat(target)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false
    throw error
  }
}

async function readManifest(agentDir: string): Promise<Manifest | undefined> {
  const manifestPath = path.join(agentDir, MANIFEST_NAME)
  if (!(await exists(manifestPath))) return undefined
  const stat = await lstat(manifestPath)
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("BMAD skill manifest is not a regular file")

  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(manifestPath, "utf8"))
  } catch {
    throw new Error("BMAD skill manifest is invalid JSON; refusing to change profile skills")
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as Manifest).schemaVersion !== MANIFEST_VERSION ||
    typeof (parsed as Manifest).sourceCommit !== "string" ||
    !(parsed as Manifest).entries ||
    typeof (parsed as Manifest).entries !== "object" ||
    Array.isArray((parsed as Manifest).entries)
  ) {
    throw new Error("BMAD skill manifest has an unsupported format")
  }

  const manifest = parsed as Manifest
  for (const [name, digest] of Object.entries(manifest.entries)) {
    if (!MANAGED_NAMES.includes(name) || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error("BMAD skill manifest contains an invalid managed entry")
    }
  }
  return manifest
}

async function validateSourceTree(root: string, target: string): Promise<void> {
  const relative = path.relative(root, target)
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("BMAD source path escapes the pinned checkout")
  }
  const stat = await lstat(target)
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error(`BMAD source directory is missing or unsafe: ${relative}`)
  }
  const names = await readdir(target)
  for (const name of names) {
    const child = path.join(target, name)
    const childStat = await lstat(child)
    if (childStat.isSymbolicLink()) throw new Error(`BMAD source contains a symlink: ${path.join(relative, name)}`)
    if (childStat.isDirectory()) await validateSourceTree(root, child)
    else if (!childStat.isFile()) throw new Error(`BMAD source contains a non-file entry: ${path.join(relative, name)}`)
  }
}


export async function installBmadSkillsFromSource(agentDir: string, sourceRoot: string): Promise<void> {
  const root = path.resolve(agentDir)
  const skillsRoot = path.join(root, "skills")
  const manifestPath = path.join(root, MANIFEST_NAME)
  await mkdir(root, { recursive: true })

  if (await exists(skillsRoot)) {
    const stat = await lstat(skillsRoot)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Profile skills path is not a regular directory")
  }

  const previous = await readManifest(root)
  const previousEntries = previous?.entries ?? {}
  const names = [...MANAGED_NAMES]
  for (const name of Object.keys(previousEntries)) {
    if (!names.includes(name)) throw new Error(`Unsupported managed BMAD entry: ${name}`)
  }

  for (const name of names) {
    const target = path.join(skillsRoot, name)
    if (!(await exists(target))) continue
    if (!previousEntries[name]) {
      throw new Error(`Refusing to overwrite an unmanaged profile skill: ${name}`)
    }
    if ((await hashPath(target)) !== previousEntries[name]) {
      throw new Error(`Managed BMAD skill was modified; preserving it: ${name}`)
    }
  }

  const stage = await mkdtemp(path.join(root, ".bmad-skills-stage-"))
  const stagedSkills = path.join(stage, "skills")
  const backup = path.join(stage, "backup")
  const movedToBackup: string[] = []
  const installed: string[] = []
  let manifestBackedUp = false
  let manifestInstalled = false

  try {
    await mkdir(stagedSkills, { recursive: true })
    await mkdir(backup, { recursive: true })
    const entries: Record<string, string> = {}

    for (const [name, relativeSource] of SKILL_SOURCES) {
      const source = path.resolve(sourceRoot, relativeSource)
      await validateSourceTree(path.resolve(sourceRoot), source)
      const staged = path.join(stagedSkills, name)
      await cp(source, staged, { recursive: true, errorOnExist: true })
      entries[name] = await hashPath(staged)
    }

    const licenseSource = path.resolve(sourceRoot, "LICENSE")
    const licenseStat = await lstat(licenseSource)
    if (!licenseStat.isFile() || licenseStat.isSymbolicLink()) throw new Error("BMAD source license is missing or unsafe")
    const licenseStaged = path.join(stagedSkills, "LICENSE-BMAD-METHOD")
    await copyFile(licenseSource, licenseStaged)
    entries["LICENSE-BMAD-METHOD"] = await hashPath(licenseStaged)

    const next: Manifest = { schemaVersion: MANIFEST_VERSION, sourceCommit: BMAD_SOURCE_COMMIT, entries }
    await writeFile(path.join(stage, "manifest.json"), `${JSON.stringify(next, null, 2)}\n`, { flag: "wx" })

    await mkdir(skillsRoot, { recursive: true })
    for (const name of names) {
      const target = path.join(skillsRoot, name)
      if (await exists(target)) {
        await rename(target, path.join(backup, name))
        movedToBackup.push(name)
      }
      await rename(path.join(stagedSkills, name), target)
      installed.push(name)
    }

    if (await exists(manifestPath)) {
      await rename(manifestPath, path.join(backup, MANIFEST_NAME))
      manifestBackedUp = true
    }
    await rename(path.join(stage, "manifest.json"), manifestPath)
    manifestInstalled = true
  } catch (error) {
    if (manifestInstalled) await rm(manifestPath, { force: true })
    for (const name of installed.reverse()) await rm(path.join(skillsRoot, name), { recursive: true, force: true })
    for (const name of movedToBackup.reverse()) {
      const saved = path.join(backup, name)
      if (await exists(saved)) await rename(saved, path.join(skillsRoot, name))
    }
    if (manifestBackedUp) {
      const savedManifest = path.join(backup, MANIFEST_NAME)
      if (await exists(savedManifest)) await rename(savedManifest, manifestPath)
    }
    throw error
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

export async function removeBmadSkills(agentDir: string): Promise<{ removed: string[]; preserved: string[] }> {
  const root = path.resolve(agentDir)
  const manifest = await readManifest(root)
  if (!manifest) return { removed: [], preserved: [] }

  const skillsRoot = path.join(root, "skills")
  const stage = await mkdtemp(path.join(root, ".bmad-skills-remove-"))
  const removed: string[] = []
  const preserved: string[] = []
  let manifestMoved = false
  let nextManifestInstalled = false
  const nextEntries: Record<string, string> = {}

  try {
    for (const [name, expectedHash] of Object.entries(manifest.entries)) {
      const target = path.join(skillsRoot, name)
      if (!(await exists(target))) continue
      if ((await hashPath(target)) !== expectedHash) {
        preserved.push(name)
        nextEntries[name] = expectedHash
        continue
      }
      await rename(target, path.join(stage, name))
      removed.push(name)
    }

    if (preserved.length > 0) {
      const next: Manifest = { ...manifest, entries: nextEntries }
      await writeFile(path.join(stage, "manifest.json"), `${JSON.stringify(next, null, 2)}\n`, { flag: "wx" })
      await rename(path.join(root, MANIFEST_NAME), path.join(stage, "old-manifest.json"))
      manifestMoved = true
      await rename(path.join(stage, "manifest.json"), path.join(root, MANIFEST_NAME))
      nextManifestInstalled = true
    } else {
      await rename(path.join(root, MANIFEST_NAME), path.join(stage, "old-manifest.json"))
      manifestMoved = true
    }
  } catch (error) {
    if (nextManifestInstalled) await rm(path.join(root, MANIFEST_NAME), { force: true })
    if (manifestMoved) await rename(path.join(stage, "old-manifest.json"), path.join(root, MANIFEST_NAME))
    for (const name of removed.reverse()) {
      const saved = path.join(stage, name)
      if (await exists(saved)) await rename(saved, path.join(skillsRoot, name))
    }
    throw error
  } finally {
    await rm(stage, { recursive: true, force: true })
  }

  if (await exists(skillsRoot) && (await readdir(skillsRoot)).length === 0) {
    await rm(skillsRoot, { recursive: true })
  }
  return { removed, preserved }
}

export function registerBmadProfileCommands(
  pi: CommandRegistrar,
  getAgentDir: () => Promise<string>,
  downloadSource: () => Promise<DownloadedBmadSource> = downloadPinnedBmadSource,
): void {
  const runInstall = async (context: CommandContext, label: string) => {
    if (context.agent.kind !== "main") {
      context.ui.notify(`Run /${label} from the main session.`, "warning")
      return
    }
    let source: DownloadedBmadSource | undefined
    try {
      source = await downloadSource()
      await installBmadSkillsFromSource(await getAgentDir(), source.root)
      context.ui.notify(`BMAD v7.1.0 skills initialized in the active OMP profile. Restart OMP to load them.`, "info")
    } catch (error) {
      context.ui.notify(error instanceof Error ? error.message : String(error), "error")
    } finally {
      if (source) {
        await source.cleanup().catch(error => {
          context.ui.notify(`BMAD source cleanup failed: ${error instanceof Error ? error.message : String(error)}`, "warning")
        })
      }
    }
  }

  pi.registerCommand("omp:bmad-init", {
    description: "Download and initialize BMAD v7.1.0 skills in the active OMP profile",
    handler: (_args, context) => runInstall(context, "omp:bmad-init"),
  })
  pi.registerCommand("omp:bmad-update", {
    description: "Refresh the managed BMAD v7.1.0 skills in the active OMP profile",
    handler: (_args, context) => runInstall(context, "omp:bmad-update"),
  })
  pi.registerCommand("omp:bmad-remove", {
    description: "Remove unmodified BMAD skills managed by this profile",
    handler: async (_args, context) => {
      if (context.agent.kind !== "main") {
        context.ui.notify("Run /omp:bmad-remove from the main session.", "warning")
        return
      }
      try {
        const result = await removeBmadSkills(await getAgentDir())
        const message = result.preserved.length
          ? `Removed ${result.removed.length} BMAD entries; preserved modified entries: ${result.preserved.join(", ")}.`
          : `Removed ${result.removed.length} managed BMAD entries.`
        context.ui.notify(message, result.preserved.length ? "warning" : "info")
      } catch (error) {
        context.ui.notify(error instanceof Error ? error.message : String(error), "error")
      }
    },
  })
}
