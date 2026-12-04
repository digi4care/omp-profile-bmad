export type GitHubRelease = {
  tag: string
  name: string
  prerelease: boolean
  publishedAt: string
  url: string
  body: string
}

type GitHubReleasePayload = {
  tag_name?: unknown
  name?: unknown
  draft?: unknown
  prerelease?: unknown
  published_at?: unknown
  html_url?: unknown
  body?: unknown
}

type Version = [number, number, number]

export const BMAD_REPOSITORY = "bmad-code-org/BMAD-METHOD"
export const BMAD_UI_REPOSITORY = "digi4care/bmad-ui"

function nextReleasePage(link: string | null, repository: string): string | undefined {
  const next = link?.split(",")
    .map(entry => entry.match(/<([^>]+)>;\s*rel="next"/)?.[1])
    .find(Boolean)
  if (!next) return undefined

  const url = new URL(next)
  if (url.origin !== "https://api.github.com" || url.pathname !== `/repos/${repository}/releases`) {
    throw new Error("GitHub returned an unexpected release pagination URL.")
  }
  return url.href
}

export async function listGitHubReleases(
  repository: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubRelease[]> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)) {
    throw new Error(`Invalid GitHub repository: ${repository}`)
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "omp-bmad-profile",
  }
  const releases: GitHubRelease[] = []
  let url: string | undefined = `https://api.github.com/repos/${repository}/releases?per_page=100`
  for (let page = 0; url; page += 1) {
    if (page >= 20) throw new Error(`GitHub returned too many release pages for ${repository}.`)
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(10_000) })
    if (!response.ok) {
      throw new Error(`GitHub release lookup for ${repository} failed (${response.status} ${response.statusText}).`)
    }

    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) throw new Error(`GitHub returned an invalid release list for ${repository}.`)
    for (const release of payload as GitHubReleasePayload[]) {
      if (release.draft !== false || typeof release.tag_name !== "string") continue
      releases.push({
        tag: release.tag_name,
        name: typeof release.name === "string" && release.name.trim() ? release.name : release.tag_name,
        prerelease: release.prerelease === true,
        publishedAt: typeof release.published_at === "string" ? release.published_at : "",
        url: typeof release.html_url === "string" ? release.html_url : "",
        body: typeof release.body === "string" ? release.body : "",
      })
    }
    url = nextReleasePage(response.headers.get("link"), repository)
  }
  return releases
}

function parseVersion(value: string): Version | undefined {
  const match = value.trim().match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:[-+][0-9A-Za-z.-]+)?$/)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined
}

export function isSemverReleaseTag(tag: string): boolean {
  return parseVersion(tag) !== undefined
}

function compareVersions(left: Version, right: Version): number {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

export function latestStableRelease(releases: GitHubRelease[]): GitHubRelease | undefined {
  return releases
    .filter(release => !release.prerelease && !release.tag.includes("-") && parseVersion(release.tag))
    .sort((left, right) => compareVersions(parseVersion(right.tag)!, parseVersion(left.tag)!))[0]
}

export function ompCompatibilityRange(release: GitHubRelease): string | undefined {
  if (release.prerelease || release.tag.includes("-")) return undefined
  return release.body.match(/^OMP-Compatible:\s*(>=\d+\.\d+\.\d+\s+<\d+\.\d+\.\d+)\s*$/im)?.[1]
}

export function isOmpVersionCompatibleWithRange(range: string, ompVersion: string): boolean {
  const operators = range.trim().split(/\s+/)
  if (operators.length !== 2) return false
  const [minimum, maximum] = operators
  if (!minimum.startsWith(">=") || !maximum.startsWith("<")) return false
  const supportedFrom = parseVersion(minimum.slice(2))
  const supportedUntil = parseVersion(maximum.slice(1))
  const current = parseVersion(ompVersion)
  if (!supportedFrom || !supportedUntil || !current) return false
  return compareVersions(current, supportedFrom) >= 0 && compareVersions(current, supportedUntil) < 0
}

export function isOmpCompatibleUiRelease(release: GitHubRelease, ompVersion: string): boolean {
  const range = ompCompatibilityRange(release)
  return range !== undefined && isOmpVersionCompatibleWithRange(range, ompVersion)
}

export function compatibleUiReleases(releases: GitHubRelease[], ompVersion: string): GitHubRelease[] {
  return releases.filter(release => parseVersion(release.tag) && isOmpCompatibleUiRelease(release, ompVersion))
}
