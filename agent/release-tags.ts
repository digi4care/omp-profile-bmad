export type GitHubTag = {
  tag: string
  commit: string
}

type GitHubTagPayload = {
  name?: unknown
  commit?: { sha?: unknown }
}

type Version = [number, number, number]

export const BMAD_REPOSITORY = "bmad-code-org/BMAD-METHOD"
export const BMAD_UI_REPOSITORY = "digi4care/bmad-ui"

function nextTagPage(link: string | null, repository: string): string | undefined {
  const next = link?.split(",")
    .map(entry => entry.match(/<([^>]+)>;\s*rel="next"/)?.[1])
    .find(Boolean)
  if (!next) return undefined

  const url = new URL(next)
  const isTagsPath =
    url.pathname === `/repos/${repository}/tags` ||
    /^\/repositories\/\d+\/tags$/.test(url.pathname)
  if (url.origin !== "https://api.github.com" || !isTagsPath) {
    throw new Error("GitHub returned an unexpected tag pagination URL.")
  }
  return url.href
}

export async function listGitHubTags(
  repository: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubTag[]> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error(`Invalid GitHub repository: ${repository}`)
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "omp-bmad-profile",
  }
  const tags: GitHubTag[] = []
  let url: string | undefined = `https://api.github.com/repos/${repository}/tags?per_page=100`
  for (let page = 0; url; page += 1) {
    if (page >= 20) throw new Error(`GitHub returned too many tag pages for ${repository}.`)
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(10_000) })
    if (!response.ok) {
      throw new Error(`GitHub tag lookup for ${repository} failed (${response.status} ${response.statusText}).`)
    }

    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) throw new Error(`GitHub returned an invalid tag list for ${repository}.`)
    for (const tag of payload as GitHubTagPayload[]) {
      if (typeof tag.name !== "string" || typeof tag.commit?.sha !== "string") continue
      tags.push({ tag: tag.name, commit: tag.commit.sha })
    }
    url = nextTagPage(response.headers.get("link"), repository)
  }
  return tags
}

function parseVersion(value: string): Version | undefined {
  const match = value.trim().match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:[-+][0-9A-Za-z.-]+)?$/)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined
}

function compareVersions(left: Version, right: Version): number {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

export function isStableSemverTag(tag: string): boolean {
  return !tag.includes("-") && parseVersion(tag) !== undefined
}

export function stableGitHubTags(tags: GitHubTag[]): GitHubTag[] {
  return tags
    .filter(item => isStableSemverTag(item.tag))
    .sort((left, right) => compareVersions(parseVersion(right.tag)!, parseVersion(left.tag)!))
}

export function latestStableTag(tags: GitHubTag[]): GitHubTag | undefined {
  return stableGitHubTags(tags)[0]
}
