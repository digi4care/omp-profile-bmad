import { createHash } from "node:crypto"
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {
  BMAD_REPOSITORY,
  BmadModuleSource,
  isSafeSkillName,
  sameRepository,
  sourcePathMatches,
} from "../domain/module-source.ts"
import {
  latestStableTag,
  listGitHubTags,
  stableGitHubTags,
  type GitHubTag,
} from "../infrastructure/github-release-tags.ts"
import { OfficialBmadInstaller } from "../infrastructure/official-bmad-installer.ts"

const MANIFEST_NAME = ".bmad-skills-manifest.json"
const MANIFEST_VERSION = 3
const PROFILE_SKILLS_DIR = "skills"
const STAGE_PREFIX = ".bmad-skills-stage-"

type InstalledModule = BmadModuleSource & {
  tag: string
  commit: string
  skills: string[]
}

type ManagedEntry = {
  sha256: string
  owners: string[]
  owned: boolean
  kind: "directory" | "file"
}

type Manifest = {
  schemaVersion: 3
  coreTag: string
  coreCommit: string
  modules: Record<string, InstalledModule>
  entries: Record<string, ManagedEntry>
}

type LegacyManifest = {
  schemaVersion: 1 | 2
  sourceTag?: string
  sourceCommit: string
  entries: Record<string, string>
}

type StageSkill = {
  name: string
  path: string
  sha256: string
  kind: "directory" | "file"
}

type ModuleStage = {
  source: BmadModuleSource
  tag: GitHubTag
  coreTag: GitHubTag
  skills: Map<string, StageSkill>
}

export type BmadModuleManagerDependencies = {
  listTags?: (repository: string) => Promise<GitHubTag[]>
  runInstaller?: (
    directory: string,
    sources: BmadModuleSource[],
    moduleTags: GitHubTag[],
    coreTag: GitHubTag,
  ) => Promise<void>
}

async function hashPath(target: string): Promise<string> {
  const hash = createHash("sha256")

  async function visit(current: string, relative: string): Promise<void> {
    const stat = await lstat(current)
    if (stat.isSymbolicLink()) throw new Error(`Refusing symlink in BMAD module content: ${current}`)
    if (stat.isDirectory()) {
      hash.update(`D\0${relative}\0`)
      const names = (await readdir(current)).sort()
      for (const name of names) {
        const childRelative = relative ? path.join(relative, name) : name
        await visit(path.join(current, name), childRelative)
      }
      return
    }
    if (!stat.isFile()) throw new Error(`Refusing non-file BMAD module content: ${current}`)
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


function validateEntryName(name: string): void {
  if (!isSafeSkillName(name)) throw new Error(`BMAD module contains an unsafe skill directory name: ${name}`)
}

function migrateLegacyManifest(legacy: LegacyManifest): Manifest {
  const source = BmadModuleSource.parse("method")
  const skills = Object.keys(legacy.entries)
  const entries: Record<string, ManagedEntry> = {}
  for (const [name, sha256] of Object.entries(legacy.entries)) {
    if (!isSafeSkillName(name) || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw new Error("BMAD skill manifest contains an invalid managed entry")
    }
    entries[name] = {
      sha256,
      owners: [source.key],
      owned: true,
      kind: name === "LICENSE-BMAD-METHOD" ? "file" : "directory",
    }
  }
  return {
    schemaVersion: MANIFEST_VERSION,
    coreTag: legacy.sourceTag ?? "legacy tag unknown",
    coreCommit: legacy.sourceCommit,
    modules: {
      [source.key]: {
        ...source,
        tag: legacy.sourceTag ?? "legacy tag unknown",
        commit: legacy.sourceCommit,
        skills,
      },
    },
    entries,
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
  if (!parsed || typeof parsed !== "object") throw new Error("BMAD skill manifest has an unsupported format")

  const candidate = parsed as Record<string, unknown>
  if (candidate.schemaVersion === 1 || candidate.schemaVersion === 2) {
    if (typeof candidate.sourceCommit !== "string" || !/^[a-f0-9]{40,64}$/i.test(candidate.sourceCommit) ||
      (candidate.sourceTag !== undefined && typeof candidate.sourceTag !== "string") ||
      !candidate.entries || typeof candidate.entries !== "object" || Array.isArray(candidate.entries)) {
      throw new Error("BMAD skill manifest has an unsupported format")
    }
    return migrateLegacyManifest(candidate as unknown as LegacyManifest)
  }
  if (
    candidate.schemaVersion !== MANIFEST_VERSION ||
    typeof candidate.coreTag !== "string" ||
    typeof candidate.coreCommit !== "string" ||
    !candidate.modules || typeof candidate.modules !== "object" || Array.isArray(candidate.modules) ||
    !candidate.entries || typeof candidate.entries !== "object" || Array.isArray(candidate.entries)
  ) {
    throw new Error("BMAD skill manifest has an unsupported format")
  }

  const manifest = candidate as unknown as Manifest
  for (const [key, module] of Object.entries(manifest.modules)) {
    if (!module || typeof module !== "object" || typeof module.selector !== "string") {
      throw new Error("BMAD skill manifest contains an invalid module record")
    }
    const source = BmadModuleSource.parse(module.selector)
    if (source.key !== key || module.key !== key || module.repository !== source.repository ||
      module.sourcePath !== source.sourcePath || module.installerSelector !== source.installerSelector ||
      typeof module.tag !== "string" || typeof module.commit !== "string" ||
      !/^[a-f0-9]{40,64}$/i.test(module.commit) || !Array.isArray(module.skills) ||
      module.skills.some(name => typeof name !== "string" || !isSafeSkillName(name))) {
      throw new Error("BMAD skill manifest contains an invalid module record")
    }
  }
  for (const [name, entry] of Object.entries(manifest.entries)) {
    if (!isSafeSkillName(name) || !entry || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !Array.isArray(entry.owners) || entry.owners.some(owner => typeof owner !== "string" || !manifest.modules[owner]) ||
      typeof entry.owned !== "boolean" || !["directory", "file"].includes(entry.kind)) {
      throw new Error("BMAD skill manifest contains an invalid managed entry")
    }
  }
  for (const [key, module] of Object.entries(manifest.modules)) {
    if (module.skills.some(name => !manifest.entries[name]?.owners.includes(key))) {
      throw new Error("BMAD skill manifest module ownership is inconsistent")
    }
  }
  for (const [name, entry] of Object.entries(manifest.entries)) {
    if (entry.owners.some(owner => !manifest.modules[owner].skills.includes(name))) {
      throw new Error("BMAD skill manifest entry ownership is inconsistent")
    }
  }
  return manifest
}

async function newestStableTag(repository: string, listTags: (repository: string) => Promise<GitHubTag[]>): Promise<GitHubTag> {
  const latest = latestStableTag(await listTags(repository))
  if (!latest) throw new Error(`No stable semantic GitHub tag was found for ${repository}.`)
  return latest
}

async function readStageSkills(
  directory: string,
  sources: BmadModuleSource[],
  moduleTags: GitHubTag[],
  coreTag: GitHubTag,
): Promise<ModuleStage[]> {
  const label = sources.map(source => source.selector).join(", ")
  const skillsRoot = path.join(directory, ".agents", "skills")
  const lockPath = path.join(directory, "skills-lock.json")
  const lockStat = await lstat(lockPath).catch(() => undefined)
  if (!lockStat?.isFile() || lockStat.isSymbolicLink()) {
    throw new Error(`Official BMAD installer did not produce a regular skills-lock.json for ${label}.`)
  }
  let lock: unknown
  try {
    lock = JSON.parse(await readFile(lockPath, "utf8"))
  } catch {
    throw new Error(`Official BMAD installer did not produce a valid skills-lock.json for ${label}.`)
  }
  const lockSkills = (lock as { skills?: unknown })?.skills
  if (!lockSkills || typeof lockSkills !== "object" || Array.isArray(lockSkills)) {
    throw new Error(`Official BMAD installer produced an invalid skills lock for ${label}.`)
  }
  const metadata = lockSkills as Record<string, { source?: unknown; commit?: unknown; skillPath?: unknown }>
  const skillsRootStat = await lstat(skillsRoot).catch(() => undefined)
  if (!skillsRootStat?.isDirectory() || skillsRootStat.isSymbolicLink()) {
    throw new Error(`Official BMAD installer produced no regular Pi skills directory for ${label}.`)
  }
  const names = await readdir(skillsRoot).catch(() => {
    throw new Error(`Official BMAD installer produced no Pi skills for ${label}.`)
  })
  const skills = new Map<string, StageSkill>()
  for (const name of names) {
    validateEntryName(name)
    const skillPath = path.join(skillsRoot, name)
    const stat = await lstat(skillPath)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Unsafe installer output: ${skillPath}`)
    const skillFile = path.join(skillPath, "SKILL.md")
    const skillStat = await lstat(skillFile).catch(() => undefined)
    if (!skillStat?.isFile() || skillStat.isSymbolicLink()) throw new Error(`Installer output is not an OMP skill: ${name}`)
    const record = metadata[name]
    if (!record || typeof record.source !== "string" ||
      typeof record.commit !== "string" || !/^[a-f0-9]{40,64}$/i.test(record.commit) ||
      typeof record.skillPath !== "string") {
      throw new Error(`Installer output is missing valid lock metadata for skill ${name}.`)
    }
    skills.set(name, { name, path: skillPath, sha256: await hashPath(skillPath), kind: "directory" })
  }
  if (sources.length !== moduleTags.length) throw new Error("BMAD installer sources and tags do not match.")

  const metadataEntries = Object.entries(metadata)
  for (const [name, record] of metadataEntries) {
    if (!record || typeof record.source !== "string" ||
      typeof record.commit !== "string" || !/^[a-f0-9]{40,64}$/i.test(record.commit) ||
      typeof record.skillPath !== "string") {
      throw new Error(`BMAD installer lock has invalid provenance metadata for skill ${name}.`)
    }
    if (!skills.has(name)) throw new Error(`BMAD installer lock references a missing skill directory: ${name}`)
  }
  const coreEntries = metadataEntries.filter(([, record]) =>
    typeof record.source === "string" && sameRepository(record.source, BMAD_REPOSITORY) &&
    typeof record.skillPath === "string" && sourcePathMatches(record.skillPath, "skills/core-tools"),
  )
  if (coreEntries.length === 0) throw new Error(`BMAD installer produced no Core Tools skills for ${label}.`)
  for (const [, record] of coreEntries) {
    if (record.commit !== coreTag.commit) {
      throw new Error(`BMAD installer resolved Core Tools to ${record.commit}, not stable tag ${coreTag.tag} @ ${coreTag.commit}.`)
    }
  }

  const moduleEntries = sources.map((source, index) => {
    const entries = metadataEntries.filter(([, record]) =>
      typeof record.source === "string" && sameRepository(record.source, source.repository) &&
      typeof record.skillPath === "string" && sourcePathMatches(record.skillPath, source.sourcePath),
    )
    if (entries.length === 0) {
      throw new Error(`The official installer produced no runtime skills for ${source.selector}.`)
    }
    for (const [, record] of entries) {
      if (record.commit !== moduleTags[index].commit) {
        throw new Error(`BMAD installer resolved ${source.selector} to ${record.commit}, not stable tag ${moduleTags[index].tag} @ ${moduleTags[index].commit}.`)
      }
    }
    return entries.map(([name]) => name)
  })
  const selectedNames = new Set(moduleEntries.flat())
  const coreNames = coreEntries.map(([name]) => name)
  const dependencies = metadataEntries
    .map(([name]) => name)
    .filter(name => !selectedNames.has(name) && !coreNames.includes(name))

  return sources.map((source, index) => {
    const stageSkills = new Map<string, StageSkill>()
    for (const name of new Set([...moduleEntries[index], ...coreNames, ...dependencies])) {
      const skill = skills.get(name)
      if (skill) stageSkills.set(name, skill)
    }
    return { source, tag: moduleTags[index], coreTag, skills: stageSkills }
  })
}

async function stageModules(
  sources: BmadModuleSource[],
  moduleTags: GitHubTag[],
  coreTag: GitHubTag,
  runInstaller: NonNullable<BmadModuleManagerDependencies["runInstaller"]>,
): Promise<{ directory: string; stages: ModuleStage[] }> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "omp-bmad-module-"))
  try {
    await runInstaller(directory, sources, moduleTags, coreTag)
    const stages = await readStageSkills(directory, sources, moduleTags, coreTag)
    return { directory, stages }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

function cloneManifest(manifest: Manifest | undefined, coreTag: GitHubTag): Manifest {
  if (!manifest) return { schemaVersion: MANIFEST_VERSION, coreTag: coreTag.tag, coreCommit: coreTag.commit, modules: {}, entries: {} }
  return {
    ...manifest,
    coreTag: coreTag.tag,
    coreCommit: coreTag.commit,
    modules: { ...manifest.modules },
    entries: Object.fromEntries(Object.entries(manifest.entries).map(([name, entry]) => [name, { ...entry, owners: [...entry.owners] }])),
  }
}

async function commitModuleStages(
  agentDir: string,
  previous: Manifest | undefined,
  stages: ModuleStage[],
): Promise<void> {
  const root = path.resolve(agentDir)
  await mkdir(root, { recursive: true })
  const rootStat = await lstat(root)
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error("Profile agent directory is not a regular directory")
  const skillsRoot = path.join(root, PROFILE_SKILLS_DIR)
  if (await exists(skillsRoot)) {
    const stat = await lstat(skillsRoot)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Profile skills path is not a regular directory")
  }

  const selected = new Set(stages.map(stage => stage.source.key))
  const coreTag = stages[0].coreTag
  if (stages.some(stage => stage.coreTag.tag !== coreTag.tag || stage.coreTag.commit !== coreTag.commit)) {
    throw new Error("Selected BMAD modules resolved different Core Tools versions; refusing a mixed profile install.")
  }
  const next = cloneManifest(previous, coreTag)
  for (const key of selected) delete next.modules[key]
  for (const [name, entry] of Object.entries(next.entries)) {
    entry.owners = entry.owners.filter(owner => !selected.has(owner))
    if (entry.owners.length === 0 && !entry.owned) delete next.entries[name]
  }

  const incoming = new Map<string, { skill: StageSkill; owners: Set<string> }>()
  for (const stage of stages) {
    const names: string[] = []
    for (const skill of stage.skills.values()) {
      const current = incoming.get(skill.name)
      if (current && current.skill.sha256 !== skill.sha256) {
        throw new Error(`BMAD modules contain different skills with the same directory name: ${skill.name}`)
      }
      if (current) current.owners.add(stage.source.key)
      else incoming.set(skill.name, { skill, owners: new Set([stage.source.key]) })
      names.push(skill.name)
    }
    next.modules[stage.source.key] = {
      ...stage.source,
      tag: stage.tag.tag,
      commit: stage.tag.commit,
      skills: [...new Set(names)].sort(),
    }
  }

  const retired = new Set<string>()
  for (const [name, entry] of Object.entries(next.entries)) {
    if (entry.owners.length > 0 || incoming.has(name)) continue
    const target = path.join(skillsRoot, name)
    if (!(await exists(target))) {
      delete next.entries[name]
      continue
    }
    const currentHash = await hashPath(target)
    if (entry.owned && currentHash === entry.sha256) {
      retired.add(name)
      delete next.entries[name]
    }
    else if (!entry.owned) delete next.entries[name]
    else next.entries[name] = { ...entry, owners: [] }
  }

  const replacements = new Set<string>()
  const unmanagedCollisions: string[] = []
  for (const [name, value] of incoming) {
    const target = path.join(skillsRoot, name)
    const previousEntry = next.entries[name]
    const wasEntry = previous?.entries[name]
    const existsAtTarget = await exists(target)
    let owned = previousEntry?.owned ?? true
    if (existsAtTarget) {
      const targetHash = await hashPath(target)
      if (wasEntry && targetHash !== wasEntry.sha256) {
        throw new Error(`Managed BMAD skill was modified; preserving it: ${name}`)
      }
      if (!wasEntry) {
        if (targetHash !== value.skill.sha256) {
          unmanagedCollisions.push(name)
          continue
        }
        owned = false
      } else if (targetHash !== value.skill.sha256) {
        const remainingOwners = previousEntry?.owners ?? []
        if (!wasEntry.owned || remainingOwners.length > 0) {
          throw new Error(`Cannot replace shared or unmanaged profile skill content: ${name}`)
        }
        replacements.add(name)
        owned = true
      }
    } else {
      owned = true
    }
    next.entries[name] = {
      sha256: value.skill.sha256,
      owners: [...new Set([...(previousEntry?.owners ?? []), ...value.owners])].sort(),
      owned,
      kind: value.skill.kind,
    }
  }
  if (unmanagedCollisions.length > 0) {
    const conflicts = unmanagedCollisions.sort().map(name => `  - ${path.join(PROFILE_SKILLS_DIR, name)}`)
    throw new Error([
      "BMAD install/update blocked by unmanaged profile skill collisions:",
      ...conflicts,
      `The existing files were left untouched. Move or back up each listed directory outside ${skillsRoot} and retry, or use a clean OMP profile.`,
    ].join("\n"))
  }

  const stageRoot = await mkdtemp(path.join(root, STAGE_PREFIX))
  const stagedSkills = path.join(stageRoot, "skills")
  const backup = path.join(stageRoot, "backup")
  const changes = new Set([...retired, ...replacements])
  const installed: string[] = []
  const backedUp: string[] = []
  let manifestBackedUp = false
  let manifestInstalled = false
  try {
    await mkdir(stagedSkills, { recursive: true })
    await mkdir(backup, { recursive: true })
    for (const [name, value] of incoming) {
      if (await exists(path.join(skillsRoot, name)) && !replacements.has(name)) continue
      await cp(value.skill.path, path.join(stagedSkills, name), { recursive: true, errorOnExist: true })
    }
    const manifestPath = path.join(root, MANIFEST_NAME)
    const nextManifest = Object.keys(next.modules).length > 0 || Object.keys(next.entries).length > 0 ? next : undefined
    if (nextManifest) await writeFile(path.join(stageRoot, "manifest.json"), `${JSON.stringify(nextManifest, null, 2)}\n`, { flag: "wx" })

    if (changes.size > 0 || incoming.size > 0) await mkdir(skillsRoot, { recursive: true })
    for (const name of changes) {
      const target = path.join(skillsRoot, name)
      if (await exists(target)) {
        await rename(target, path.join(backup, name))
        backedUp.push(name)
      }
    }
    for (const [name] of incoming) {
      const staged = path.join(stagedSkills, name)
      if (!(await exists(staged))) continue
      await rename(staged, path.join(skillsRoot, name))
      installed.push(name)
    }
    if (await exists(manifestPath)) {
      await rename(manifestPath, path.join(backup, MANIFEST_NAME))
      manifestBackedUp = true
    }
    if (nextManifest) {
      await rename(path.join(stageRoot, "manifest.json"), manifestPath)
      manifestInstalled = true
    }
  } catch (error) {
    if (manifestInstalled) await rm(path.join(root, MANIFEST_NAME), { force: true })
    for (const name of installed.reverse()) await rm(path.join(skillsRoot, name), { recursive: true, force: true })
    for (const name of backedUp.reverse()) {
      const saved = path.join(backup, name)
      if (await exists(saved)) await rename(saved, path.join(skillsRoot, name))
    }
    if (manifestBackedUp) {
      const saved = path.join(backup, MANIFEST_NAME)
      if (await exists(saved)) await rename(saved, path.join(root, MANIFEST_NAME))
    }
    throw error
  } finally {
    await rm(stageRoot, { recursive: true, force: true })
  }
  if (await exists(skillsRoot) && (await readdir(skillsRoot)).length === 0) await rm(skillsRoot, { recursive: true })
}

async function installBmadModules(
  agentDir: string,
  requested: BmadModuleSource[],
  dependencies: BmadModuleManagerDependencies = {},
  options: { update?: boolean; updateAll?: boolean } = {},
): Promise<{ installed: string[]; updated: string[] }> {
  const listTags = dependencies.listTags ?? listGitHubTags
  const officialInstaller = new OfficialBmadInstaller()
  const runInstaller: NonNullable<BmadModuleManagerDependencies["runInstaller"]> =
    dependencies.runInstaller ??
      ((directory, sources, moduleTags, coreTag) => officialInstaller.install(directory, sources, moduleTags, coreTag))
  const tagLookups = new Map<string, Promise<GitHubTag>>()
  const newest = (repository: string): Promise<GitHubTag> => {
    let lookup = tagLookups.get(repository)
    if (!lookup) {
      lookup = newestStableTag(repository, listTags)
      tagLookups.set(repository, lookup)
    }
    return lookup
  }
  const previous = await readManifest(path.resolve(agentDir))
  const installedModules = previous?.modules ?? {}
  const targets = new Map<string, BmadModuleSource>()

  if (options.update) {
    const sources = requested.length ? requested : Object.values(installedModules).map(module => BmadModuleSource.parse(module.selector))
    if (sources.length === 0) throw new Error("BMAD modules are not installed; use /omp:bmad install.")
    for (const source of sources) {
      if (!installedModules[source.key]) throw new Error(`BMAD module is not installed: ${source.selector}`)
      targets.set(source.key, source)
    }
  } else {
    for (const source of requested) {
      if (installedModules[source.key]) throw new Error(`BMAD module is already installed: ${source.selector}; use /omp:bmad update.`)
      targets.set(source.key, source)
    }
    if (targets.size === 0) throw new Error("Select at least one BMAD module to install.")
  }

  const updateAll = options.updateAll ?? (options.update === true && targets.size === Object.keys(installedModules).length)
  let coreTag: GitHubTag
  if (previous && !updateAll) {
    coreTag = { tag: previous.coreTag, commit: previous.coreCommit }
  } else {
    coreTag = await newest(BMAD_REPOSITORY)
  }

  const stageSources: BmadModuleSource[] = []
  const moduleTags: GitHubTag[] = []
  for (const source of targets.values()) {
    const moduleTag = source.pinnedRef ?? await newest(source.repository)
    if (options.update && !updateAll && installedModules[source.key]?.tag === moduleTag.tag &&
      installedModules[source.key]?.commit === moduleTag.commit && previous?.coreTag === coreTag.tag && previous.coreCommit === coreTag.commit) {
      continue
    }
    stageSources.push(source)
    moduleTags.push(moduleTag)
  }
  if (stageSources.length === 0) return { installed: [], updated: [] }
  const staged = await stageModules(stageSources, moduleTags, coreTag, runInstaller)
  try {
    await commitModuleStages(agentDir, previous, staged.stages)
    return {
      installed: options.update ? [] : staged.stages.map(stage => stage.source.selector),
      updated: options.update ? staged.stages.map(stage => stage.source.selector) : [],
    }
  } finally {
    await rm(staged.directory, { recursive: true, force: true })
  }
}

async function removeBmadModules(
  agentDir: string,
  requested: BmadModuleSource[] = [],
): Promise<{ removed: string[]; preserved: string[] }> {
  const root = path.resolve(agentDir)
  const previous = await readManifest(root)
  if (!previous) return { removed: [], preserved: [] }
  const selected = requested.length ? requested.map(source => source.key) : Object.keys(previous.modules)
  for (const key of selected) {
    if (!previous.modules[key]) throw new Error(`BMAD module is not installed: ${key}`)
  }

  const next: Manifest = {
    ...previous,
    modules: { ...previous.modules },
    entries: Object.fromEntries(Object.entries(previous.entries).map(([name, entry]) => [name, { ...entry, owners: [...entry.owners] }])),
  }
  for (const key of selected) delete next.modules[key]
  for (const entry of Object.values(next.entries)) entry.owners = entry.owners.filter(owner => !selected.includes(owner))

  const skillsRoot = path.join(root, PROFILE_SKILLS_DIR)
  const remove: string[] = []
  const preserved: string[] = []
  for (const [name, entry] of Object.entries(next.entries)) {
    if (entry.owners.length > 0) continue
    const target = path.join(skillsRoot, name)
    if (!(await exists(target))) {
      delete next.entries[name]
      continue
    }
    const currentHash = await hashPath(target)
    if (!entry.owned) {
      delete next.entries[name]
    } else if (currentHash === entry.sha256) {
      remove.push(name)
      delete next.entries[name]
    } else {
      preserved.push(name)
    }
  }

  const stageRoot = await mkdtemp(path.join(root, STAGE_PREFIX))
  const backup = path.join(stageRoot, "backup")
  const removed: string[] = []
  let manifestMoved = false
  let manifestInstalled = false
  try {
    await mkdir(backup, { recursive: true })
    const manifestPath = path.join(root, MANIFEST_NAME)
    const nextManifest = Object.keys(next.modules).length > 0 || Object.keys(next.entries).length > 0 ? next : undefined
    if (nextManifest) await writeFile(path.join(stageRoot, "manifest.json"), `${JSON.stringify(nextManifest, null, 2)}\n`, { flag: "wx" })
    for (const name of remove) {
      await rename(path.join(skillsRoot, name), path.join(backup, name))
      removed.push(name)
    }
    if (await exists(manifestPath)) {
      await rename(manifestPath, path.join(backup, MANIFEST_NAME))
      manifestMoved = true
    }
    if (nextManifest) {
      await rename(path.join(stageRoot, "manifest.json"), manifestPath)
      manifestInstalled = true
    }
  } catch (error) {
    if (manifestInstalled) await rm(path.join(root, MANIFEST_NAME), { force: true })
    if (manifestMoved) {
      const saved = path.join(backup, MANIFEST_NAME)
      if (await exists(saved)) await rename(saved, path.join(root, MANIFEST_NAME))
    }
    for (const name of removed.reverse()) {
      const saved = path.join(backup, name)
      if (await exists(saved)) await rename(saved, path.join(skillsRoot, name))
    }
    throw error
  } finally {
    await rm(stageRoot, { recursive: true, force: true })
  }
  if (await exists(skillsRoot) && (await readdir(skillsRoot)).length === 0) await rm(skillsRoot, { recursive: true })
  return { removed, preserved }
}

function tagSummary(repository: string, tags: GitHubTag[]): string {
  const stable = stableGitHubTags(tags)
  const latest = stable[0]
  return `${repository}: latest stable ${latest?.tag ?? "none"} @ ${latest?.commit ?? "unknown"}; tags: ${stable.map(tag => tag.tag).join(", ") || "none"}.`
}

export class BmadModuleManager {
  private readonly listTags: (repository: string) => Promise<GitHubTag[]>

  constructor(
    private readonly dependencies: BmadModuleManagerDependencies = {},
  ) {
    this.listTags = dependencies.listTags ?? listGitHubTags
  }

  install(agentDir: string, modules: BmadModuleSource[]): Promise<{ installed: string[]; updated: string[] }> {
    return installBmadModules(agentDir, modules, this.dependencies)
  }

  async update(agentDir: string, modules: BmadModuleSource[]): Promise<{ installed: string[]; updated: string[] }> {
    const manifest = await readManifest(agentDir)
    return installBmadModules(agentDir, modules, this.dependencies, {
      update: true,
      updateAll: modules.length === 0 || modules.length === Object.keys(manifest?.modules ?? {}).length,
    })
  }

  remove(agentDir: string, modules: BmadModuleSource[]): Promise<{ removed: string[]; preserved: string[] }> {
    return removeBmadModules(agentDir, modules)
  }

  async tags(modules: BmadModuleSource[]): Promise<string> {
    const repositories = [...new Set(modules.length ? modules.map(module => module.repository) : [BMAD_REPOSITORY])]
    const summaries = await Promise.all(repositories.map(async repository =>
      tagSummary(repository, await this.listTags(repository)),
    ))
    return summaries.join("\n")
  }

  async status(agentDir: string, modules: BmadModuleSource[]): Promise<string> {
    const manifest = await readManifest(agentDir)
    const installed = Object.values(manifest?.modules ?? {})
    const filtered = modules.length
      ? installed.filter(module => modules.some(source => source.key === module.key))
      : installed
    if (filtered.length === 0) {
      if (modules.length > 0) return "None of the selected BMAD modules are installed in the active OMP profile."
      return `No BMAD modules are installed. ${tagSummary(BMAD_REPOSITORY, await this.listTags(BMAD_REPOSITORY))}`
    }

    const repositories = [...new Set(filtered.map(module => module.repository))]
    const tagLists = new Map(await Promise.all(repositories.map(async repository =>
      [repository, await this.listTags(repository)] as const,
    )))
    const lines = filtered.map(module => {
      const source = BmadModuleSource.parse(module.selector)
      const latest = latestStableTag(tagLists.get(module.repository) ?? [])
      const target = source.pinnedRef
        ? `pinned ${source.pinnedRef.tag} @ ${source.pinnedRef.commit}`
        : latest ? `latest ${latest.tag} @ ${latest.commit}` : "no stable tag found"
      return `${module.selector}: installed ${module.tag} @ ${module.commit}; ${target}.`
    })
    lines.push(`Core Tools: ${manifest?.coreTag ?? "unknown"} @ ${manifest?.coreCommit ?? "unknown"}.`)
    return lines.join("\n")
  }
}
