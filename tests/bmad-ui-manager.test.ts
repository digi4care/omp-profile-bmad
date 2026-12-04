import { afterEach, expect, test } from "bun:test"
import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { manageBmadUi, managedBmadUiAppDirectory } from "../agent/bmad-ui-manager.ts"
import type { GitHubRelease } from "../agent/release-tags.ts"

const execFileAsync = promisify(execFile)
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

function release(tag: string, body = ""): GitHubRelease {
  return {
    tag,
    name: tag,
    prerelease: false,
    publishedAt: "2026-12-04T00:00:00Z",
    url: `https://github.com/digi4care/bmad-ui/releases/tag/${tag}`,
    body,
  }
}

async function makeCheckout(): Promise<{ root: string; commit: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-repo-test-"))
  tempDirs.push(root)
  const app = path.join(root, "_bmad-ui")
  await mkdir(app, { recursive: true })
  await writeFile(path.join(app, "package.json"), JSON.stringify({ name: "bmad-ui", scripts: { dev: "vite" } }))
  await writeFile(path.join(root, ".gitignore"), "_bmad-ui/node_modules/\n_bmad-ui/.env\n")
  const git = async (...args: string[]) => execFileAsync("git", args, { cwd: root, encoding: "utf8" })
  await git("init", "-b", "main")
  await git("config", "user.name", "OMP Test")
  await git("config", "user.email", "omp-test@example.invalid")
  await git("add", ".")
  await git("commit", "-m", "test fixture")
  await git("remote", "add", "origin", "https://github.com/digi4care/bmad-ui.git")
  const { stdout } = await git("rev-parse", "HEAD")
  return { root, commit: stdout.trim() }
}

function compatibleDependencies(root: string, commit: string, counts = { releaseLookups: 0, installs: 0, selectedTags: [] as string[] }) {
  return {
    listReleases: async () => {
      counts.releaseLookups += 1
      return [release("v0.2.1"), release("v0.3.0", "OMP-Compatible: >=19.4.0 <20.0.0")]
    },
    getOmpVersion: async () => "19.4.3",
    cloneRelease: async (tag: string, directory: string) => {
      counts.selectedTags.push(tag)
      await cp(root, directory, { recursive: true })
      return commit
    },
    installDependencies: async () => {
      counts.installs += 1
    },
    counts,
  }
}

test("lists only published bmad-ui releases declaring compatibility with the current OMP version", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const message = await manageBmadUi("tags", undefined, agentDir, {
    listReleases: async () => [release("v0.2.1", "OMP-Compatible: >=19.4.0 <20.0.0"), release("v0.3.0")],
    getOmpVersion: async () => "19.4.3",
  })

  expect(message).toContain("Latest OMP-compatible stable release: v0.2.1")
  expect(message).toContain("Compatible tags: v0.2.1")
  expect(message).toContain("Latest upstream release v0.3.0 is not marked OMP-compatible")
})

test("installs a selected compatible tag and removes only the clean managed checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  const projectDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-project-test-"))
  tempDirs.push(agentDir, projectDir)
  const projectState = path.join(projectDir, ".omp", "bmad-ui", "state.json")
  await mkdir(path.dirname(projectState), { recursive: true })
  await writeFile(projectState, "project state\n")
  const fixture = await makeCheckout()
  const counts = { releaseLookups: 0, installs: 0, selectedTags: [] as string[] }
  const dependencies = compatibleDependencies(fixture.root, fixture.commit, counts)

  const installed = await manageBmadUi("install", "v0.3.0", agentDir, dependencies)
  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-ui-manifest.json"), "utf8"))

  expect(installed).toContain("v0.3.0")
  expect(manifest).toMatchObject({
    tag: "v0.3.0",
    commit: fixture.commit,
    ompCompatibility: ">=19.4.0 <20.0.0",
  })
  expect(counts.installs).toBe(1)
  expect(counts.selectedTags).toEqual(["v0.3.0"])
  const generatedDependency = path.join(agentDir, "bmad-ui", "_bmad-ui", "node_modules", "pnpm-test")
  await mkdir(path.dirname(generatedDependency), { recursive: true })
  await writeFile(generatedDependency, "generated dependency\\n")

  const removed = await manageBmadUi("remove", undefined, agentDir, {
    listReleases: async () => { throw new Error("remove must not query GitHub") },
    getOmpVersion: async () => { throw new Error("remove must not query OMP version") },
  })

  expect(removed).toContain("Project state and project-local checkouts were untouched")
  expect(await readFile(projectState, "utf8")).toBe("project state\n")
})

test("refuses to start a managed UI outside its stored OMP compatibility range", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const fixture = await makeCheckout()
  await manageBmadUi("install", "v0.3.0", agentDir, compatibleDependencies(fixture.root, fixture.commit))

  await expect(managedBmadUiAppDirectory(agentDir, async () => "20.0.0"))
    .rejects.toThrow("does not support OMP 20.0.0")
  expect(await managedBmadUiAppDirectory(agentDir, async () => "19.4.3"))
    .toBe(path.join(agentDir, "bmad-ui", "_bmad-ui"))
})

test("refuses to remove a modified managed bmad-ui checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const fixture = await makeCheckout()
  await manageBmadUi("install", "v0.3.0", agentDir, compatibleDependencies(fixture.root, fixture.commit))
  const packageFile = path.join(agentDir, "bmad-ui", "_bmad-ui", "package.json")
  await writeFile(packageFile, "user edits\n")

  await expect(manageBmadUi("remove", undefined, agentDir)).rejects.toThrow("local changes")
  expect(await readFile(packageFile, "utf8")).toBe("user edits\n")
})

test("refuses to delete ignored user data inside the managed checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const fixture = await makeCheckout()
  await manageBmadUi("install", "v0.3.0", agentDir, compatibleDependencies(fixture.root, fixture.commit))
  const userFile = path.join(agentDir, "bmad-ui", "_bmad-ui", ".env")
  await writeFile(userFile, "user-owned\\n")

  await expect(manageBmadUi("remove", undefined, agentDir)).rejects.toThrow("local changes")
  expect(await readFile(userFile, "utf8")).toBe("user-owned\\n")
})
