export const BMAD_REPOSITORY = "bmad-code-org/BMAD-METHOD"

export type ModulePin = {
  tag: string
  commit: string
}

// Tracked source pins for clean-checkout reproducibility. The gitignored root
// skills-lock.json is not a source pin; only entries here are authoritative.
const PINNED_MODULE_REFS: Record<string, ModulePin> = {
  "bmad-code-org/bmad-method-test-architecture-enterprise/skills": {
    tag: "v4.10.3",
    commit: "c54253c304c812c7e6ac8a313378a526b019c73d",
  },
}

export class BmadModuleSource {
  private constructor(
    readonly key: string,
    readonly selector: string,
    readonly repository: string,
    readonly sourcePath: string,
    readonly installerSelector: string,
  ) {}

  get pinnedRef(): ModulePin | undefined {
    return PINNED_MODULE_REFS[this.key]
  }

  static parse(selector: string): BmadModuleSource {
    const trimmed = selector.trim()
    if (!trimmed || trimmed.startsWith("-") || trimmed.includes("#")) {
      throw new Error(`Invalid module selector: ${selector}`)
    }

    let source = trimmed
    if (/^https:\/\/github\.com\//i.test(source)) {
      const url = new URL(source)
      if (url.search || url.hash) {
        throw new Error("Pass a GitHub module path without a ref; stable tags are resolved automatically.")
      }
      source = url.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "")
    }

    const parts = source.split("/")
    if (parts.length === 1 && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(source)) {
      const normalized = source.toLowerCase()
      const sourcePath = `skills/${normalized}`
      return new BmadModuleSource(
        `${BMAD_REPOSITORY.toLowerCase()}/${sourcePath}`,
        normalized,
        BMAD_REPOSITORY,
        sourcePath,
        normalized,
      )
    }

    if (parts.length < 2 || parts.some(part => !part || part === "." || part === ".." || !/^[A-Za-z0-9_.-]+$/.test(part))) {
      throw new Error(`Use a BMAD module code or GitHub source such as owner/repo/path: ${selector}`)
    }
    const repository = `${parts[0]}/${parts[1]}`
    const sourcePath = parts.slice(2).join("/")
    const canonicalSource = sourcePath ? `${repository}/${sourcePath}` : repository
    return new BmadModuleSource(
      canonicalSource.toLowerCase(),
      canonicalSource,
      repository,
      sourcePath,
      canonicalSource,
    )
  }

  static parseArguments(values: string[]): BmadModuleSource[] {
    const selectors: string[] = []
    for (let index = 0; index < values.length; index += 1) {
      const value = values[index]
      if (value === "-m" || value === "--modules") {
        const next = values[++index]
        if (!next) throw new Error(`${value} requires a comma-separated module list.`)
        selectors.push(...next.split(","))
      } else if (value.startsWith("--modules=")) {
        selectors.push(...value.slice("--modules=".length).split(","))
      } else if (value.startsWith("-")) {
        throw new Error(`Unsupported option: ${value}`)
      } else {
        selectors.push(...value.split(","))
      }
    }

    const sources = selectors.map(BmadModuleSource.parse)
    const seen = new Set<string>()
    for (const source of sources) {
      if (seen.has(source.key)) throw new Error(`Module selected more than once: ${source.selector}`)
      seen.add(source.key)
    }
    return sources
  }
}

export function sameRepository(left: string, right: string): boolean {
  return left.replace(/\.git$/i, "").toLowerCase() === right.replace(/\.git$/i, "").toLowerCase()
}

export function sourcePathMatches(skillPath: string, modulePath: string): boolean {
  const normalized = skillPath.replaceAll("\\", "/").replace(/^\/+/, "")
  if (!modulePath) return true
  return normalized === modulePath || normalized.startsWith(`${modulePath}/`)
}

export function isSafeSkillName(value: string): boolean {
  return value.length > 0 && value !== "." && value !== ".." &&
    !value.includes("/") && !value.includes("\\") && !value.includes("\0") &&
    value.split(/[\\/]/).at(-1) === value
}
