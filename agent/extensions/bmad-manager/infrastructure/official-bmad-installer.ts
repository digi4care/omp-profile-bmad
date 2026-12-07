import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { BMAD_REPOSITORY } from "../domain/module-source.ts"
import type { BmadModuleSource } from "../domain/module-source.ts"
import type { GitHubTag } from "./github-release-tags.ts"

const execFileAsync = promisify(execFile)
const CORE_TOOLS_SELECTOR = `${BMAD_REPOSITORY}/skills/core-tools`
const INSTALLER_TIMEOUT_MS = 300_000

type RunNpxOptions = {
  cwd: string
  encoding: "utf8"
  maxBuffer: number
  timeout: number
}

type RunNpx = (args: string[], options: RunNpxOptions) => Promise<unknown>

export class OfficialBmadInstaller {
  constructor(
    private readonly runNpx: RunNpx = (args, options) => execFileAsync("npx", args, options),
  ) {}

  async install(
    directory: string,
    sources: BmadModuleSource[],
    moduleTags: GitHubTag[],
    coreTag: GitHubTag,
  ): Promise<void> {
    const nodeMajor = Number(process.versions.node.split(".")[0])
    if (nodeMajor < 22) throw new Error("The official bmad-method installer requires Node.js 22 or newer.")

    const modules = [
      ...sources.map((source, index) => `${source.installerSelector}#${moduleTags[index].tag}`),
      `${CORE_TOOLS_SELECTOR}#${coreTag.tag}`,
    ].join(",")
    try {
      await this.runNpx([
        "--yes",
        "bmad-method",
        "install",
        "-m",
        modules,
        "-t",
        "pi",
        "-y",
      ], {
        cwd: directory,
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
        timeout: INSTALLER_TIMEOUT_MS,
      })
    } catch (error) {
      const failure = error as NodeJS.ErrnoException & { stderr?: string; stdout?: string }
      const detail = (failure.stderr || failure.stdout || failure.message || "unknown installer error").trim()
      throw new Error(`Official BMAD installer failed for ${sources.map(source => source.selector).join(", ")}: ${detail}`)
    }
  }
}
