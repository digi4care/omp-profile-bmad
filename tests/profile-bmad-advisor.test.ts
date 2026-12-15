import { expect, test } from "bun:test"
import { YAML } from "bun"

const configFile = new URL("../agent/config.yml", import.meta.url)
const rosterFile = new URL("../agent/WATCHDOG.yml", import.meta.url)
const guidanceFile = new URL("../agent/WATCHDOG.md", import.meta.url)

test("the profile activates a read-only BMAD advisor for the main session", async () => {
  const config = YAML.parse(await Bun.file(configFile).text()) as {
    advisor: { enabled: boolean; continueSeverity: string }
  }
  const roster = YAML.parse(await Bun.file(rosterFile).text()) as {
    advisors: Array<{
      name: string
      scope: string
      reviewMode: string
      reviewInterval: number
      includeReasoning: boolean
      tools: string[]
      maxNotesPerUpdate: number
    }>
  }
  const guidance = await Bun.file(guidanceFile).text()

  expect(config.advisor).toEqual({ enabled: true, continueSeverity: "blocker" })
  expect(roster.advisors).toHaveLength(1)
  expect(roster.advisors[0]).toMatchObject({
    name: "BMad Method Guard",
    scope: "main",
    reviewMode: "turn",
    reviewInterval: 1,
    includeReasoning: false,
    tools: ["read", "grep", "glob"],
    maxNotesPerUpdate: 1,
  })
  expect(guidance).toContain("Stay silent when the primary is following a suitable route")
  expect(guidance).toContain("Use `blocker` only when continuing would cross a required approval gate")
  expect(guidance).toContain("Do not repeat a route that is already correct")
  expect(guidance).toContain("Recommend `/bmad:status` when the user asks where the work stands")
  expect(guidance).toContain("Recommend `/bmad:resume` only when the user wants to continue")
  expect(guidance).toContain("whose next step is already authorized and is not awaiting an approval gate")
  expect(guidance).toContain("must never claim to have invoked it")
  expect(guidance).toContain("Do not confuse BMAD skill personas with OMP task agents")
  expect(guidance).toContain("OMP tool approval with project approval")
  expect(guidance).toContain("The BMAD module manager owns the post-update model-based instruction review")
  expect(guidance).not.toContain("automatically do a read-only, scenario-based regression review")
})
