import { afterEach, expect, test } from "bun:test"
import { execFile } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { manageBmadUi, managedBmadUiAppDirectory } from "../agent/bmad-ui-manager.ts"
import type { GitHubTag } from "../agent/release-tags.ts"

const execFileAsync = promisify(execFile)
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(directory => rm(directory, { recursive: true, force: true })))
})

const tag = (name: string, commit: string): GitHubTag => ({ tag: name, commit })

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

function tagDependencies(
  root: string,
  commit: string,
  availableTags: GitHubTag[],
  counts = { tagLookups: 0, installs: 0, selectedTags: [] as string[] },
) {
  return {
    listTags: async () => {
      counts.tagLookups += 1
      return availableTags
    },
    cloneTag: async (selectedTag: string, directory: string) => {
      counts.selectedTags.push(selectedTag)
      await cp(root, directory, { recursive: true })
      return commit
    },
    installDependencies: async () => {
      counts.installs += 1
    },
    counts,
  }
}

test("lists the latest stable bmad-ui GitHub tag", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const message = await manageBmadUi("tags", agentDir, {
    listTags: async () => [
      tag("v0.2.1", "old-commit"),
      tag("v0.3.0", "latest-commit"),
      tag("v0.4.0-rc.1", "prerelease-commit"),
      tag("web-bundles-v1.0.0", "other-product"),
    ],
  })

  expect(message).toContain("Latest stable tag: v0.3.0 @ latest-commit")
  expect(message).toContain("Stable tags: v0.3.0 (latest stable), v0.2.1")
  expect(message).not.toContain("web-bundles-v1.0.0")
})

test("installs and updates to the latest tag, then removes only the managed checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  const projectDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-project-test-"))
  tempDirs.push(agentDir, projectDir)
  const projectState = path.join(projectDir, ".omp", "bmad-ui", "state.json")
  await mkdir(path.dirname(projectState), { recursive: true })
  await writeFile(projectState, "project state\n")
  const fixture = await makeCheckout()
  const counts = { tagLookups: 0, installs: 0, selectedTags: [] as string[] }
  const firstVersion = tagDependencies(fixture.root, fixture.commit, [tag("v0.2.1", fixture.commit)], counts)
  const latestVersion = tagDependencies(fixture.root, fixture.commit, [
    tag("v0.2.1", fixture.commit),
    tag("v0.3.0", fixture.commit),
  ], counts)

  const installed = await manageBmadUi("install", agentDir, firstVersion)
  const updated = await manageBmadUi("update", agentDir, latestVersion)
  const manifest = JSON.parse(await readFile(path.join(agentDir, ".bmad-ui-manifest.json"), "utf8"))

  expect(installed).toContain("v0.2.1")
  expect(updated).toContain("v0.3.0")
  expect(manifest).toMatchObject({ tag: "v0.3.0", commit: fixture.commit })
  expect(manifest).not.toHaveProperty("ompCompatibility")
  expect(counts.installs).toBe(2)
  expect(counts.selectedTags).toEqual(["v0.2.1", "v0.3.0"])
  expect(counts.tagLookups).toBe(2)
  const generatedDependency = path.join(agentDir, "bmad-ui", "_bmad-ui", "node_modules", "pnpm-test")
  await mkdir(path.dirname(generatedDependency), { recursive: true })
  await writeFile(generatedDependency, "generated dependency\n")
  expect(await managedBmadUiAppDirectory(agentDir)).toBe(path.join(agentDir, "bmad-ui", "_bmad-ui"))

  const removed = await manageBmadUi("remove", agentDir)

  expect(removed).toContain("Project state and project-local checkouts were untouched")
  expect(await readFile(projectState, "utf8")).toBe("project state\n")
})

test("refuses to remove a modified managed bmad-ui checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const fixture = await makeCheckout()
  await manageBmadUi("install", agentDir, tagDependencies(fixture.root, fixture.commit, [tag("v0.2.1", fixture.commit)]))
  const packageFile = path.join(agentDir, "bmad-ui", "_bmad-ui", "package.json")
  await writeFile(packageFile, "user edits\n")

  await expect(manageBmadUi("remove", agentDir)).rejects.toThrow("local changes")
  expect(await readFile(packageFile, "utf8")).toBe("user edits\n")
})

test("refuses to delete ignored user data inside the managed checkout", async () => {
  const agentDir = await mkdtemp(path.join(os.tmpdir(), "bmad-ui-agent-test-"))
  tempDirs.push(agentDir)
  const fixture = await makeCheckout()
  await manageBmadUi("install", agentDir, tagDependencies(fixture.root, fixture.commit, [tag("v0.2.1", fixture.commit)]))
  const userFile = path.join(agentDir, "bmad-ui", "_bmad-ui", ".env")
  await writeFile(userFile, "user-owned\n")

  await expect(manageBmadUi("remove", agentDir)).rejects.toThrow("local changes")
  expect(await readFile(userFile, "utf8")).toBe("user-owned\n")
})
