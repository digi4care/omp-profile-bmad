import { expect, test } from "bun:test"
import {
  compatibleUiReleases,
  isOmpVersionCompatibleWithRange,
  isSemverReleaseTag,
  latestStableRelease,
  listGitHubReleases,
  type GitHubRelease,
} from "../agent/release-tags.ts"

const release = (tag: string, options: Partial<GitHubRelease> = {}): GitHubRelease => ({
  tag,
  name: tag,
  prerelease: false,
  publishedAt: "2026-01-01T00:00:00Z",
  url: `https://github.com/digi4care/bmad-ui/releases/tag/${tag}`,
  body: "",
  ...options,
})

test("selects the highest stable semantic release rather than the newest publication date", () => {
  const releases = [
    release("v7.1.0", { publishedAt: "2026-12-01T00:00:00Z" }),
    release("v7.2.0", { publishedAt: "2026-11-01T00:00:00Z" }),
    release("v7.3.0-rc.1", { prerelease: true, publishedAt: "2026-12-02T00:00:00Z" }),
  ]

  expect(latestStableRelease(releases)?.tag).toBe("v7.2.0")
})

test("accepts semantic release tags and filters unrelated repository tags", () => {
  expect(isSemverReleaseTag("v7.2.0")).toBe(true)
  expect(isSemverReleaseTag("v6.0.0-Beta.8")).toBe(true)
  expect(isSemverReleaseTag("web-bundles-v1.0.0")).toBe(false)
})

test("enforces OMP compatibility range boundaries", () => {
  const range = ">=19.4.0 <20.0.0"
  expect(isOmpVersionCompatibleWithRange(range, "19.3.9")).toBe(false)
  expect(isOmpVersionCompatibleWithRange(range, "19.4.0")).toBe(true)
  expect(isOmpVersionCompatibleWithRange(range, "20.0.0")).toBe(false)
  expect(isOmpVersionCompatibleWithRange(`${range} ignored`, "19.4.3")).toBe(false)
})

test("offers only UI releases whose declared OMP range includes the installed version", () => {
  const releases = [
    release("v0.2.1"),
    release("v0.3.0", { body: "OMP-Compatible: >=19.4.0 <20.0.0" }),
    release("v0.4.0", { body: "OMP-Compatible: >=20.0.0 <21.0.0" }),
    release("v0.5.0-rc.1", { prerelease: true, body: "OMP-Compatible: >=19.0.0 <20.0.0" }),
  ]

  expect(compatibleUiReleases(releases, "19.4.3").map(item => item.tag)).toEqual(["v0.3.0"])
})

test("fetches published release tags from GitHub and ignores drafts", async () => {
  let requestedUrl = ""
  const fetcher: typeof fetch = async (input, init) => {
    requestedUrl = String(input)
    expect(new Headers(init?.headers).get("User-Agent")).toBe("omp-bmad-profile")
    return new Response(JSON.stringify([
      { tag_name: "v1.0.0", name: "One", draft: false, prerelease: false, html_url: "https://example.test/1", body: "ok" },
      { tag_name: "v2.0.0", draft: true, prerelease: false },
    ]), { status: 200, headers: { "content-type": "application/json" } })
  }

  const result = await listGitHubReleases("owner/repo", fetcher)

  expect(requestedUrl).toBe("https://api.github.com/repos/owner/repo/releases?per_page=100")
  expect(result.map(item => item.tag)).toEqual(["v1.0.0"])
})
test("follows GitHub release pagination links", async () => {
  const requestedUrls: string[] = []
  const fetcher: typeof fetch = async input => {
    requestedUrls.push(String(input))
    const firstPage = requestedUrls.length === 1
    return new Response(JSON.stringify([
      { tag_name: firstPage ? "v2.0.0" : "v1.0.0", draft: false, prerelease: false },
    ]), {
      status: 200,
      headers: firstPage
        ? { link: '<https://api.github.com/repos/owner/repo/releases?per_page=100&page=2>; rel="next"' }
        : {},
    })
  }

  const releases = await listGitHubReleases("owner/repo", fetcher)

  expect(requestedUrls).toHaveLength(2)
  expect(releases.map(release => release.tag)).toEqual(["v2.0.0", "v1.0.0"])
})
