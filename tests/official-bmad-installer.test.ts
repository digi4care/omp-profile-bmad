import { expect, test } from "bun:test"
import { BmadModuleSource } from "../agent/extensions/bmad-manager/domain/module-source.ts"
import { OfficialBmadInstaller } from "../agent/extensions/bmad-manager/infrastructure/official-bmad-installer.ts"

test("pins every selected module to the resolved stable tag", async () => {
  let invocation: { args: string[]; cwd: string } | undefined
  const installer = new OfficialBmadInstaller(async (args, options) => {
    invocation = { args, cwd: options.cwd }
  })

  await installer.install(
    "/tmp/bmad-stage",
    [
      BmadModuleSource.parse("creative"),
      BmadModuleSource.parse("bmad-code-org/bmad-method-test-architecture-enterprise/skills"),
    ],
    [
      { tag: "v7.2.0", commit: "c978bf8542c3f13f734dc70356266d40514c3a94" },
      { tag: "v4.10.3", commit: "c54253c304c812c7e6ac8a313378a526b019c73d" },
    ],
    { tag: "v7.2.0", commit: "c978bf8542c3f13f734dc70356266d40514c3a94" },
  )

  expect(invocation).toEqual({
    args: [
      "--yes",
      "bmad-method",
      "install",
      "-m",
      "creative#v7.2.0,bmad-code-org/bmad-method-test-architecture-enterprise/skills#v4.10.3,bmad-code-org/BMAD-METHOD/skills/core-tools#v7.2.0",
      "-t",
      "pi",
      "-y",
    ],
    cwd: "/tmp/bmad-stage",
  })
})
