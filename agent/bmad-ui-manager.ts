import { execFile } from "node:child_process"
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"
import {
  BMAD_UI_REPOSITORY,
  listGitHubTags,
  stableGitHubTags,
  type GitHubTag,
} from "./release-tags.ts"

const execFileAsync = promisify(execFile)
const UI_REPOSITORY_URL = `https://github.com/${BMAD_UI_REPOSITORY}.git`
const UI_DIRECTORY_NAME = "bmad-ui"
const MANIFEST_NAME = ".bmad-ui-manifest.json"
const UI_MANIFEST_VERSION = 1

export type BmadUiManifest = {
  schemaVersion: 1
  repository: string
  tag: string
  commit: string
}

export type BmadUiManagerDependencies = {
  listTags?: (repository: string) => Promise<GitHubTag[]>
  cloneTag?: (tag: string, directory: string) => Promise<string>
  installDependencies?: (appDirectory: string) => Promise<void>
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


async function cloneTag(tag: string, directory: string): Promise<string> {
  await runGit([
    "clone",
    "--filter=blob:none",
    "--depth",
    "1",
    "--branch",
    tag,
    UI_REPOSITORY_URL,
    directory,
  ])
  const commit = await runGit(["-C", directory, "rev-parse", "HEAD"])
  const tagCommit = await runGit(["-C", directory, "rev-parse", `refs/tags/${tag}^{commit}`])
  const origin = await runGit(["-C", directory, "remote", "get-url", "origin"])
  if (commit !== tagCommit) throw new Error(`Cloned bmad-ui tag ${tag} resolved to a different commit.`)
  if (origin !== UI_REPOSITORY_URL) throw new Error("Cloned bmad-ui checkout has an unexpected origin.")
  return commit
}

async function installDependencies(appDirectory: string): Promise<void> {
  await execFileAsync("npm", [
    "exec",
    "--yes",
    "--package=pnpm@10.19.0",
    "--",
    "pnpm",
    "--dir",
    appDirectory,
    "install",
    "--frozen-lockfile",
  ], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024, timeout: 600_000 })
}

async function readManifest(agentDir: string): Promise<BmadUiManifest | undefined> {
  const manifestPath = path.join(agentDir, MANIFEST_NAME)
  try {
    const stat = await lstat(manifestPath)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("bmad-ui manifest is not a regular file")
    const parsed: unknown = JSON.parse(await readFile(manifestPath, "utf8"))
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as BmadUiManifest).schemaVersion !== UI_MANIFEST_VERSION ||
      (parsed as BmadUiManifest).repository !== BMAD_UI_REPOSITORY ||
      typeof (parsed as BmadUiManifest).tag !== "string" ||
      typeof (parsed as BmadUiManifest).commit !== "string"
    ) {
      throw new Error("bmad-ui manifest has an unsupported format")
    }
    return parsed as BmadUiManifest
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
    throw error
  }
}

async function userOwnedChanges(directory: string): Promise<string[]> {
  const status = await runGit(["-C", directory, "status", "--porcelain", "--ignored=matching"])
  return status.split("\n").filter(line => {
    if (!line) return false
    const state = line.slice(0, 2)
    const file = line.slice(3).replace(/^"|"$/g, "")
    return !(state === "!!" && (file === "_bmad-ui/node_modules/" || file.startsWith("_bmad-ui/node_modules/")))
  })
}

async function verifyManagedCheckout(agentDir: string, manifest: BmadUiManifest): Promise<string> {
  const directory = path.join(agentDir, UI_DIRECTORY_NAME)
  const stat = await lstat(directory)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Managed bmad-ui path is not a regular directory.")
  const origin = await runGit(["-C", directory, "remote", "get-url", "origin"])
  const commit = await runGit(["-C", directory, "rev-parse", "HEAD"])
  const changes = await userOwnedChanges(directory)
  if (origin !== UI_REPOSITORY_URL || commit !== manifest.commit) {
    throw new Error("Managed bmad-ui checkout no longer matches its manifest; preserving it.")
  }
  if (changes.length > 0) throw new Error("Managed bmad-ui checkout has local changes; preserving it.")
  return directory
}

async function validateUiCheckout(directory: string): Promise<string> {
  const appDirectory = path.join(directory, "_bmad-ui")
  const packageJson = JSON.parse(await readFile(path.join(appDirectory, "package.json"), "utf8")) as {
    name?: unknown
    scripts?: { dev?: unknown }
  }
  if (packageJson.name !== "bmad-ui" || typeof packageJson.scripts?.dev !== "string") {
    throw new Error("The selected bmad-ui tag does not contain the expected _bmad-ui application.")
  }
  return appDirectory
}

async function atomicWriteManifest(agentDir: string, manifest: BmadUiManifest): Promise<void> {
  const tempRoot = await mkdtemp(path.join(agentDir, ".bmad-ui-manifest-"))
  try {
    const staged = path.join(tempRoot, "manifest.json")
    await writeFile(staged, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" })
    await rename(staged, path.join(agentDir, MANIFEST_NAME))
  } finally {
    await rm(tempRoot, { recursive: true, force: true })
  }
}

export async function managedBmadUiAppDirectory(agentDir: string): Promise<string | undefined> {
  const manifest = await readManifest(agentDir)
  if (!manifest) return undefined
  await verifyManagedCheckout(agentDir, manifest)
  return validateUiCheckout(path.join(agentDir, UI_DIRECTORY_NAME))
}

export async function manageBmadUi(
  action: "status" | "tags" | "install" | "update" | "remove",
  agentDir: string,
  dependencies: BmadUiManagerDependencies = {},
): Promise<string> {
  const manifest = await readManifest(agentDir)
  if (action === "remove") {
    if (!manifest) return "No profile-managed bmad-ui installation to remove. Project-local checkouts are untouched."
    const directory = await verifyManagedCheckout(agentDir, manifest)
    const tempRoot = await mkdtemp(path.join(agentDir, ".bmad-ui-remove-"))
    const savedCheckout = path.join(tempRoot, UI_DIRECTORY_NAME)
    const savedManifest = path.join(tempRoot, MANIFEST_NAME)
    let checkoutMoved = false
    try {
      await rename(directory, savedCheckout)
      checkoutMoved = true
      await rename(path.join(agentDir, MANIFEST_NAME), savedManifest)
      await rm(tempRoot, { recursive: true, force: true })
      return `Removed profile-managed bmad-ui ${manifest.tag}. Project state and project-local checkouts were untouched.`
    } catch (error) {
      if (checkoutMoved) await rename(savedCheckout, directory)
      throw error
    } finally {
      await rm(tempRoot, { recursive: true, force: true })
    }
  }

  const tags = await (dependencies.listTags ?? listGitHubTags)(BMAD_UI_REPOSITORY)
  const stable = stableGitHubTags(tags)
  const latest = stable[0]
  if (action === "status" || action === "tags") {
    const current = manifest
      ? `Installed: ${manifest.tag} @ ${manifest.commit}.`
      : "bmad-ui is not installed in this profile."
    const available = stable.map(item =>
      `${item.tag}${item.tag === latest?.tag ? " (latest stable)" : ""}`,
    ).join(", ") || "none"
    return `${current} Latest stable tag: ${latest?.tag ?? "none"} @ ${latest?.commit ?? "unknown"}. Stable tags: ${available}. Use /omp:bmad-ui install or /omp:bmad-ui update.`
  }

  if (!latest) throw new Error("No stable semantic bmad-ui GitHub tag was found.")
  if (action === "install" && manifest) throw new Error("bmad-ui is already installed; use /omp:bmad-ui update.")
  if (action === "update" && !manifest) throw new Error("bmad-ui is not installed; use /omp:bmad-ui install.")
  if (manifest?.tag === latest.tag && manifest.commit === latest.commit) {
    return `bmad-ui ${latest.tag} is already the latest installed tag.`
  }

  const agentRoot = path.resolve(agentDir)
  await mkdir(agentRoot, { recursive: true })
  const target = path.join(agentRoot, UI_DIRECTORY_NAME)
  if (action === "install") {
    try {
      await lstat(target)
      throw new Error("Refusing to overwrite an unmanaged profile bmad-ui directory.")
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    }
  }
  if (action === "update" && manifest) await verifyManagedCheckout(agentRoot, manifest)

  const stageRoot = await mkdtemp(path.join(agentRoot, ".bmad-ui-stage-"))
  const stagedCheckout = path.join(stageRoot, "checkout")
  const backup = path.join(stageRoot, "previous")
  let previousMoved = false
  let checkoutInstalled = false
  let manifestWritten = false

  try {
    const commit = await (dependencies.cloneTag ?? cloneTag)(latest.tag, stagedCheckout)
    if (commit !== latest.commit) {
      throw new Error(`Downloaded bmad-ui ${latest.tag} @ ${commit} does not match GitHub tag commit ${latest.commit}.`)
    }
    const appDirectory = await validateUiCheckout(stagedCheckout)
    await (dependencies.installDependencies ?? installDependencies)(appDirectory)
    const origin = await runGit(["-C", stagedCheckout, "remote", "get-url", "origin"])
    const changes = await runGit(["-C", stagedCheckout, "status", "--porcelain"])
    if (origin !== UI_REPOSITORY_URL || changes) {
      throw new Error("Downloaded bmad-ui checkout failed its ownership or clean-tree check.")
    }

    if (manifest) {
      await rename(target, backup)
      previousMoved = true
    }
    await rename(stagedCheckout, target)
    checkoutInstalled = true
    await atomicWriteManifest(agentRoot, {
      schemaVersion: UI_MANIFEST_VERSION,
      repository: BMAD_UI_REPOSITORY,
      tag: latest.tag,
      commit,
    })
    manifestWritten = true
    const verb = manifest ? "updated" : "installed"
    return `bmad-ui ${latest.tag} ${verb} in the active OMP profile. Run /omp:bmad-ui to start it.`
  } catch (error) {
    if (manifestWritten) await rm(path.join(agentRoot, MANIFEST_NAME), { force: true })
    if (checkoutInstalled) await rm(target, { recursive: true, force: true })
    if (previousMoved) await rename(backup, target)
    throw error
  } finally {
    await rm(stageRoot, { recursive: true, force: true })
  }
}
