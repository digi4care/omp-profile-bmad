import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"

const SUPPORTED_PR_OPERATIONS: Record<string, true> = { pr_create: true, pr_update: true, pr_push: true }
const DEFAULT_BRANCH_NAMES: Record<string, true> = { main: true, master: true, trunk: true }

type GitState =
  | { kind: "clean"; root: string; branch: string; repository: string; defaultBranch: string }
  | { kind: "dirty"; root: string; branch: string; repository: string; defaultBranch: string; paths: string[] }
  | { kind: "default"; root: string; branch: string; repository: string }
  | { kind: "ambiguous"; reason: string }

function runGit(cwd: string, args: string[]): string | undefined {
  const result = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" })
  if (result.exitCode !== 0) return undefined
  const output = new TextDecoder().decode(result.stdout)
  return args[0] === "status" ? output.replace(/\n$/, "") : output.trim()
}

function repositoryFromRemote(remote: string): string | undefined {
  const value = remote.trim().replace(/\.git$/i, "")
  const match = value.match(/^(?:https?:\/\/|ssh:\/\/)?(?:[^/@:]+@)?([^/:]+)[:/]([^/]+)\/([^/]+)$/i)
  if (!match) return undefined
  return `${match[1].toLowerCase()}/${match[2]}/${match[3]}`
}

function safeText(value: unknown): string {
  if (typeof value !== "string") return ""
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 240)
}

function formatFieldValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(safeText(value))
  if (typeof value === "number" || typeof value === "boolean" || value === null) return JSON.stringify(value)
  if (Array.isArray(value)) {
    const items = value.map(item => {
      if (typeof item === "string") return safeText(item)
      if (typeof item === "number" || typeof item === "boolean" || item === null) return JSON.stringify(item)
      if (item && typeof item === "object") return JSON.stringify(item)
      return String(item)
    })
    return items.length > 0 ? `[${items.join(", ")}]` : "[]"
  }
  if (value && typeof value === "object") {
    try {
      return JSON.stringify(value)
    } catch {
      return "[unserializable object]"
    }
  }
  return String(value)
}

function readGitState(cwd: string): GitState {
  const root = runGit(cwd, ["rev-parse", "--show-toplevel"])
  const branch = runGit(cwd, ["branch", "--show-current"])
  if (!root || !branch) return { kind: "ambiguous", reason: "The repository root or current branch could not be read." }

  const defaultRef = runGit(root, ["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"])
  const configuredDefault = defaultRef?.replace(/^refs\/remotes\/origin\//, "")
  const conventional = ["main", "master", "trunk"].filter(name => runGit(root, ["show-ref", "--verify", `refs/heads/${name}`]) !== undefined)
  const defaultBranch = configuredDefault || (conventional.length === 1 ? conventional[0] : undefined)
  if (Object.hasOwn(DEFAULT_BRANCH_NAMES, branch) || (defaultBranch !== undefined && branch === defaultBranch)) {
    const origin = runGit(root, ["remote", "get-url", "origin"])
    return { kind: "default", root, branch, repository: origin ? repositoryFromRemote(origin) || "" : "" }
  }
  if (!defaultBranch) return { kind: "ambiguous", reason: "The repository default branch could not be determined." }

  const origin = runGit(root, ["remote", "get-url", "origin"])
  const repository = origin ? repositoryFromRemote(origin) : undefined
  if (!repository) return { kind: "ambiguous", reason: "The target GitHub repository could not be resolved from origin." }

  const status = runGit(root, ["status", "--porcelain=v1", "--untracked-files=all"])
  if (status === undefined) return { kind: "ambiguous", reason: "Git status could not be read." }
  if (status.length > 0) {
    const paths = status.split("\n").filter(Boolean).map(line => line.slice(3))
    return { kind: "dirty", root, branch, repository, defaultBranch, paths }
  }
  return { kind: "clean", root, branch, repository, defaultBranch }
}

function pushRemoteForBranch(root: string, branch: string): { name: string; url: string } | undefined {
  const name = runGit(root, ["config", "--get", `branch.${branch}.pushRemote`])
    || runGit(root, ["config", "--get", `branch.${branch}.remote`])
  if (!name) return undefined
  const url = runGit(root, ["remote", "get-url", name])
  if (!url) return undefined
  return { name, url }
}

const PULL_REQUEST_URL_PATTERN = /^https:\/\/([^/]+)\/([^/]+\/[^/]+)\/pull\/(\d+)(?:\/.*)?$/

function pullRequestRepository(pr: string): string | undefined {
  const match = pr.trim().match(PULL_REQUEST_URL_PATTERN)
  if (!match) return undefined
  return `${match[1].toLowerCase()}/${match[2].toLowerCase()}`
}

function pullRequestNumber(pr: string): string | undefined {
  const match = pr.trim().match(PULL_REQUEST_URL_PATTERN)
  return match?.[3]
}

function prCheckoutBranchName(pr: unknown): string | undefined {
  const refs = Array.isArray(pr) ? pr : typeof pr === "string" ? [pr] : []
  const ref = refs.map(value => (typeof value === "string" ? value.trim() : "")).find(Boolean)
  if (!ref) return undefined
  const number = /^#?(\d+)$/.exec(ref)?.[1] ?? pullRequestNumber(ref)
  return number ? `pr-${number}` : undefined
}

function operationDescription(
  op: string,
  input: Record<string, unknown>,
  state: Extract<GitState, { kind: "clean" | "dirty" }>,
): { text: string; repository: string } | undefined {
  const explicitRepo = safeText(input.repo)
  const repository = explicitRepo || state.repository
  if (op === "pr_create") {
    const head = safeText(input.head) || state.branch
    const base = safeText(input.base) || state.defaultBranch
    const title = safeText(input.title) || (input.fill === true ? "title/body from GitHub metadata" : "unspecified title")
    const details: string[] = [`from ${head} into ${base}`, `title: ${title}`]
    if (input.fill !== undefined) details.push(`fill: ${input.fill === true}`)
    if (input.draft !== undefined) details.push(`draft: ${input.draft === true}`)
    if (input.body !== undefined) {
      const body = typeof input.body === "string" ? input.body : ""
      details.push(`body: supplied (${body.length} chars)${body.length > 0 ? ` ${JSON.stringify(safeText(body))}` : ""}`)
    }
    for (const key of ["reviewer", "assignee", "label"] as const) {
      if (input[key] === undefined) continue
      const values = Array.isArray(input[key]) ? (input[key] as unknown[]).map(value => safeText(value)).filter(Boolean) : [safeText(input[key])]
      details.push(`${key}: ${values.length > 0 ? values.join(", ") : "(empty)"}`)
    }
    const handled: Record<string, true> = { op: true, repo: true, head: true, base: true, title: true, fill: true, draft: true, body: true, reviewer: true, assignee: true, label: true }
    for (const [key, value] of Object.entries(input)) {
      if (handled[key] || value === undefined) continue
      details.push(`${key}: ${formatFieldValue(value)}`)
    }
    return {
      repository,
      text: `Create a pull request in ${repository}; ${details.join("; ")}.`,
    }
  }
  if (op === "pr_update") {
    const pr = typeof input.pr === "string" ? input.pr.trim() : ""
    if (!pr) return undefined
    const prRepository = pullRequestRepository(pr)
    const prUrlLike = /^https?:\/\//i.test(pr) || pr.includes("/pull/")
    if (prUrlLike && !prRepository) return undefined
    if (prRepository && explicitRepo && lockTarget(explicitRepo, state.repository) !== lockTarget(prRepository, state.repository)) {
      return undefined
    }
    const targetRepository = prRepository || repository
    const changes = ["title", "body", "base", "reviewer", "assignee", "label", "draft", "state"]
      .filter(key => input[key] !== undefined)
      .join(", ") || "unspecified changes"
    return {
      repository: targetRepository,
      text: `Update pull request ${safeText(pr)} in ${targetRepository}; changes: ${changes}.`,
    }
  }
  const explicitBranch = safeText(input.branch)
  const branchFromPr = explicitBranch ? undefined : prCheckoutBranchName(input.pr)
  if (!explicitBranch && input.pr !== undefined && !branchFromPr) return undefined
  const branch = explicitBranch || branchFromPr || state.branch
  const remote = pushRemoteForBranch(state.root, branch)
  const remoteRepository = remote ? repositoryFromRemote(remote.url) : undefined
  const headRef = runGit(state.root, ["config", "--get", `branch.${branch}.ompPrHeadRef`])
  if (!remote || !remoteRepository || !headRef) return undefined
  const details = [`local branch ${branch}`, `to ${remoteRepository} (${remote.name}, branch ${headRef})`]
  if (input.forceWithLease !== undefined) details.push(`forceWithLease: ${input.forceWithLease === true}`)
  if (input.pr !== undefined) details.push(`pr: ${formatFieldValue(input.pr)}`)
  const handled: Record<string, true> = { op: true, branch: true, pr: true, forceWithLease: true }
  for (const [key, value] of Object.entries(input)) {
    if (handled[key] || value === undefined) continue
    details.push(`${key}: ${formatFieldValue(value)}`)
  }
  return {
    repository: remoteRepository,
    text: `Push ${details.join("; ")}.`,
  }
}

 function makeRepositoryLock() {
   const heldByRepository = new Map<string, string>()
   const heldByCall = new Map<string, string>()
 
   return {
     acquire(repository: string, toolCallId: string): boolean {
       if (heldByRepository.has(repository)) return false
       heldByRepository.set(repository, toolCallId)
       heldByCall.set(toolCallId, repository)
       return true
     },
     release(toolCallId: string) {
       const repository = heldByCall.get(toolCallId)
       if (!repository) return
       if (heldByRepository.get(repository) === toolCallId) heldByRepository.delete(repository)
       heldByCall.delete(toolCallId)
     },
     releaseAll() {
       heldByRepository.clear()
       heldByCall.clear()
     },
   }
 }

function lockTarget(explicitRepo: string, localRepository: string): string {
  if (!explicitRepo) return localRepository.toLowerCase()
  const normalized = explicitRepo.replace(/^https?:\/\//i, "").replace(/\.git$/i, "").replace(/\/$/, "")
  if (normalized.includes("/")) {
    const segments = normalized.split("/").filter(Boolean)
    if (segments.length === 2) {
      return `${localRepository.split("/")[0]}/${segments[0]}/${segments[1]}`.toLowerCase()
    }
    if (segments.length === 3) return segments.join("/").toLowerCase()
  }
  return normalized.toLowerCase()
}

export function registerGitHubPrGuard(pi: ExtensionAPI): void {
  const locks = makeRepositoryLock()

  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "github") return
    const input = event.input as Record<string, unknown>
    const op = typeof input.op === "string" ? input.op : ""
    if (!Object.hasOwn(SUPPORTED_PR_OPERATIONS, op)) return

    const state = readGitState(ctx.cwd)
    if (state.kind === "default") {
      return { block: true, reason: `Blocked ${op} on default branch ${state.branch}; use a non-default branch.` }
    }
    if (state.kind === "ambiguous") {
      return { block: true, reason: `Blocked ${op}: ${state.reason}` }
    }

    if (state.kind === "dirty" && (op === "pr_create" || op === "pr_push")) {
      const sanitized = state.paths.map(safeText).filter(Boolean)
      const shown = sanitized.slice(0, 5)
      const remaining = Math.max(0, state.paths.length - shown.length)
      const inventory = shown.length > 0 ? shown.join(", ") : "(path names unavailable)"
      const overflow = remaining > 0 ? `, ... (${remaining} more)` : ""
      return {
        block: true,
        reason: `Blocked ${op}: repository worktree is dirty (${state.paths.length} changed/untracked path(s): ${inventory}${overflow}). Attribute each path and route it: identify exact task-owned paths separately from unrelated or unknown paths, and get explicit user authorization before any selective commit of task-owned paths only. Do not stage, commit, reset, clean, restore, or discard unrelated or unknown paths; preserve unrelated or unknown paths untouched. Retry only when the worktree is clean.`,
      }
    }

    if (!ctx.hasUI) {
      return { block: true, reason: `Blocked ${op}: an interactive Steward confirmation is unavailable.` }
    }

    if (state.kind === "dirty") {
      const choice = await ctx.ui.select(
        "BMAD Steward: repository has uncommitted changes",
        [
          { label: "proceed", description: `Continue with ${state.paths.length} changed or untracked path(s): ${state.paths.slice(0, 5).map(safeText).join(", ")}${state.paths.length > 5 ? ", …" : ""}.` },
          { label: "isolate", description: "Unavailable for structured GitHub PR operations; this will stop the call." },
          { label: "stop", description: "Cancel this PR operation." },
        ],
      )
      if (choice !== "proceed") {
        return { block: true, reason: choice === "isolate" ? "Isolation is unavailable for this operation; call stopped." : "Steward stopped the PR operation." }
      }
    }

    const operation = operationDescription(op, input, state)
    if (!operation) {
      return { block: true, reason: `Blocked ${op}: the exact repository and target could not be resolved.` }
    }
    const confirmed = await ctx.ui.confirm("BMAD Steward: authorize remote PR operation", operation.text)
    if (!confirmed) return { block: true, reason: `Steward did not authorize ${op}.` }

    const target = lockTarget(operation.repository, state.repository)
    if (!locks.acquire(target, event.toolCallId)) {
      return { block: true, reason: `Another supported PR operation is already running for ${target}; retry after it finishes.` }
    }
  })

   pi.on("tool_result", event => {
     locks.release(event.toolCallId)
   })
 
   pi.on("tool_execution_end", event => {
     locks.release(event.toolCallId)
   })
 
   pi.on("tool_approval_resolved", event => {
     if (!event.approved) locks.release(event.toolCallId)
   })
 
   pi.on("session_shutdown", () => {
     locks.releaseAll()
   })
 }
