import { expect, test } from "bun:test"
import {
  latestStableTag,
  listGitHubTags,
  stableGitHubTags,
  type GitHubTag,
} from "../agent/extensions/bmad-manager/infrastructure/github-release-tags.ts"

const tag = (name: string, commit = "abc123"): GitHubTag => ({ tag: name, commit })

test("selects and sorts stable semantic tags, excluding prereleases and unrelated tags", () => {
  const tags = [
    tag("v7.1.0"),
    tag("v7.2.0"),
    tag("v7.3.0-rc.1"),
    tag("web-bundles-v1.0.0"),
  ]

  expect(latestStableTag(tags)?.tag).toBe("v7.2.0")
  expect(stableGitHubTags(tags).map(item => item.tag)).toEqual(["v7.2.0", "v7.1.0"])
})

test("fetches tag names and commit SHAs from GitHub", async () => {
  let requestedUrl = ""
  const fetcher: typeof fetch = async (input, init) => {
    requestedUrl = String(input)
    expect(new Headers(init?.headers).get("User-Agent")).toBe("omp-bmad-profile")
    return new Response(JSON.stringify([
      { name: "v1.2.0", commit: { sha: "abc123" } },
      { name: "web-bundles-v1.0.0", commit: { sha: "def456" } },
      { name: "invalid", commit: {} },
    ]), { status: 200, headers: { "content-type": "application/json" } })
  }

  const tags = await listGitHubTags("owner/repo", fetcher)

  expect(requestedUrl).toBe("https://api.github.com/repos/owner/repo/tags?per_page=100")
  expect(tags).toEqual([
    { tag: "v1.2.0", commit: "abc123" },
    { tag: "web-bundles-v1.0.0", commit: "def456" },
  ])
})

test("uses authenticated GitHub tags when the public API is rate-limited", async () => {
  let authenticatedRepository = ""
  const fetcher: typeof fetch = async () => new Response("rate limit exceeded", {
    status: 403,
    statusText: "Forbidden",
  })

  const tags = await listGitHubTags("owner/repo", fetcher, async repository => {
    authenticatedRepository = repository
    return [tag("v1.2.0", "authenticated-commit")]
  })

  expect(authenticatedRepository).toBe("owner/repo")
  expect(tags).toEqual([tag("v1.2.0", "authenticated-commit")])
})

test("explains how to resolve a rate limit when gh authentication is unavailable", async () => {
  const fetcher: typeof fetch = async () => new Response("rate limit exceeded", {
    status: 403,
    statusText: "Forbidden",
  })

  await expect(listGitHubTags("owner/repo", fetcher, async () => {
    throw new Error("gh is not authenticated")
  })).rejects.toThrow("authenticated gh fallback failed: gh is not authenticated")
})

test("follows GitHub tag pagination links", async () => {
  const requestedUrls: string[] = []
  const fetcher: typeof fetch = async input => {
    requestedUrls.push(String(input))
    const firstPage = requestedUrls.length === 1
    return new Response(JSON.stringify([
      { name: firstPage ? "v2.0.0" : "v1.0.0", commit: { sha: firstPage ? "new" : "old" } },
    ]), {
      status: 200,
      headers: firstPage
        ? { link: '<https://api.github.com/repos/owner/repo/tags?per_page=100&page=2>; rel="next"' }
        : {},
    })
  }

  const tags = await listGitHubTags("owner/repo", fetcher)

  expect(requestedUrls).toHaveLength(2)
  expect(tags.map(item => item.tag)).toEqual(["v2.0.0", "v1.0.0"])
})

test("follows GitHub numeric-repository pagination links", async () => {
  const requestedUrls: string[] = []
  const fetcher: typeof fetch = async input => {
    requestedUrls.push(String(input))
    const firstPage = requestedUrls.length === 1
    return new Response(JSON.stringify([
      { name: firstPage ? "v2.0.0" : "v1.0.0", commit: { sha: firstPage ? "new" : "old" } },
    ]), {
      status: 200,
      headers: firstPage
        ? { link: '<https://api.github.com/repositories/965615190/tags?per_page=100&page=2>; rel="next"' }
        : {},
    })
  }

  const tags = await listGitHubTags("bmad-code-org/BMAD-METHOD", fetcher)

  expect(requestedUrls).toEqual([
    "https://api.github.com/repos/bmad-code-org/BMAD-METHOD/tags?per_page=100",
    "https://api.github.com/repositories/965615190/tags?per_page=100&page=2",
  ])
  expect(tags.map(item => item.tag)).toEqual(["v2.0.0", "v1.0.0"])
})
