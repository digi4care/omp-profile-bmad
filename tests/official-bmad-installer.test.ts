import { expect, test } from "bun:test"
import { BmadModuleSource } from "../agent/extensions/bmad-manager/domain/module-source.ts"
import { OfficialBmadInstaller } from "../agent/extensions/bmad-manager/infrastructure/official-bmad-installer.ts"

test("runs the documented BMAD installer command in the staging directory", async () => {
  let invocation: { args: string[]; cwd: string } | undefined
  const installer = new OfficialBmadInstaller(async (args, options) => {
    invocation = { args, cwd: options.cwd }
  })

  await installer.install("/tmp/bmad-stage", [
    BmadModuleSource.parse("method"),
    BmadModuleSource.parse("bmad-code-org/bmad-module-game-dev-studio"),
  ])

  expect(invocation).toEqual({
    args: [
      "--yes",
      "bmad-method",
      "install",
      "-m",
      "method,bmad-code-org/bmad-module-game-dev-studio",
      "-t",
      "pi",
      "-y",
    ],
    cwd: "/tmp/bmad-stage",
  })
})
