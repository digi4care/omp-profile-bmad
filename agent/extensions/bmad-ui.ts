import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { getAgentDir } from "@oh-my-pi/pi-utils/dirs";
import { registerBmadProfileCommands } from "../bmad-skills.ts";

const START_TIMEOUT_MS = 20_000;
const STOP_TIMEOUT_MS = 2_000;

let uiProcess: ChildProcess | undefined;
let uiUrl: string | undefined;
let startPromise: Promise<string> | undefined;

type UiLocation = {
  directory: string;
  projectRoot: string;
  stateDir?: string;
};

function findUiDirectory(cwd: string): UiLocation | undefined {
  let directory = path.resolve(cwd);

  while (true) {
    for (const candidate of [directory, path.join(directory, "_bmad-ui")]) {
      const packageFile = path.join(candidate, "package.json");
      if (!existsSync(packageFile)) continue;

      try {
        const packageJson = JSON.parse(readFileSync(packageFile, "utf8")) as {
          name?: unknown;
          scripts?: { dev?: unknown };
        };
        if (packageJson.name === "bmad-ui" && typeof packageJson.scripts?.dev === "string") {
          const projectRoot = directory;
          return {
            directory: candidate,
            projectRoot,
            stateDir: existsSync(path.join(candidate, ".git"))
              ? path.join(projectRoot, ".omp", "bmad-ui")
              : undefined,
          };
        }

        if (packageJson.name === "bmad-method-ui") {
          const appDirectory = path.join(candidate, "_bmad-ui");
          const appPackageFile = path.join(appDirectory, "package.json");
          if (!existsSync(appPackageFile)) continue;
          const appPackage = JSON.parse(readFileSync(appPackageFile, "utf8")) as {
            name?: unknown;
            scripts?: { dev?: unknown };
          };
          if (appPackage.name === "bmad-ui" && typeof appPackage.scripts?.dev === "string") {
            const projectRoot = path.dirname(candidate);
            return {
              directory: appDirectory,
              projectRoot,
              stateDir: path.join(projectRoot, ".omp", "bmad-ui"),
            };
          }
        }
      } catch {
        // Ignore unrelated or incomplete package files while walking to the project root.
      }
    }

    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

function signalProcessGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;

  try {
    if (process.platform !== "win32") {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    // The process may have exited between the state check and the signal.
  }
}

function waitForClose(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);

  return new Promise(resolve => {
    let settled = false;
    const finish = (closed: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.off("close", onClose);
      resolve(closed);
    };
    const onClose = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once("close", onClose);
  });
}

async function stopUi(): Promise<void> {
  const child = uiProcess;
  uiProcess = undefined;
  uiUrl = undefined;
  if (!child || child.exitCode !== null || child.signalCode !== null) return;

  signalProcessGroup(child, "SIGTERM");
  if (await waitForClose(child, STOP_TIMEOUT_MS)) return;

  signalProcessGroup(child, "SIGKILL");
  await waitForClose(child, STOP_TIMEOUT_MS);
}

async function startUi(cwd: string, agentDir: string): Promise<string> {
  if (uiProcess && uiProcess.exitCode === null && uiProcess.signalCode === null && uiUrl) {
    return Promise.resolve(uiUrl);
  }
  if (startPromise) return startPromise;

  const projectRoot = path.resolve(cwd);
  const managedDirectory = await managedBmadUiAppDirectory(agentDir);
  const uiLocation = managedDirectory
    ? {
        directory: managedDirectory,
        projectRoot,
        stateDir: path.join(projectRoot, ".omp", "bmad-ui"),
      }
    : findUiDirectory(cwd);
  if (!uiLocation) {
    return Promise.reject(
      new Error("Could not find a bmad-ui checkout. Run /omp:bmad-ui tags, then install an OMP-compatible release, or place a project-local checkout in _bmad-ui/."),
    );
  }
  const { directory: uiDirectory, projectRoot: uiProjectRoot, stateDir } = uiLocation;
  if (!existsSync(path.join(uiDirectory, "node_modules"))) {
    return Promise.reject(
      new Error(`Dependencies are missing in ${uiDirectory}; run pnpm install there first.`),
    );
  }

  const child = spawn("npm", ["run", "dev", "--", "--host", "127.0.0.1"], {
    cwd: uiDirectory,
    env: {
      ...process.env,
      BMAD_PROJECT_ROOT: uiProjectRoot,
      ...(stateDir ? { BMAD_UI_STATE_DIR: stateDir } : {}),
    },
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  uiProcess = child;
  child.once("close", () => {
    if (uiProcess === child) {
      uiProcess = undefined;
      uiUrl = undefined;
    }
  });

  let recentOutput = "";
  const { promise: startup, resolve, reject } = Promise.withResolvers<string>();
  let settled = false;
  const finish = (error?: Error, url?: string) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    if (error) reject(error);
    else if (url) resolve(url);
  };
  const onOutput = (chunk: Buffer | string) => {
    recentOutput = `${recentOutput}${chunk.toString()}`.slice(-4_000);
    const match = recentOutput.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/?/);
    if (match) finish(undefined, match[0]);
  };
  const timer = setTimeout(() => {
    finish(new Error(`bmad-ui did not report a local URL within ${START_TIMEOUT_MS / 1_000} seconds.`));
  }, START_TIMEOUT_MS);

  child.stdout?.on("data", onOutput);
  child.stderr?.on("data", onOutput);
  child.once("error", error => finish(new Error(`Could not start bmad-ui: ${error.message}`)));
  child.once("close", code => {
    finish(new Error(`bmad-ui exited before becoming ready (code ${code ?? "unknown"}).${recentOutput ? ` ${recentOutput.trim()}` : ""}`));
  });

  startPromise = startup
    .then(url => {
      uiUrl = url;
      return url;
    })
    .catch(async error => {
      await stopUi();
      throw error;
    })
    .finally(() => {
      startPromise = undefined;
    });
  return startPromise;
}

export default function bmadUiExtension(pi: ExtensionAPI): void {
  pi.registerCommand("omp:bmad-ui", {
    description: "Start or manage the OMP-compatible bmad-ui release for this profile",
    handler: async (args, ctx) => {
      if (ctx.agent.kind !== "main") {
        ctx.ui.notify("Run /omp:bmad-ui from the main session.", "warning");
        return;
      }

      const [action, tag, ...extra] = args.trim().split(/\s+/).filter(Boolean);
      if (!action || action === "start") {
        if (tag || extra.length) {
          ctx.ui.notify("Usage: /omp:bmad-ui [start|status|tags|install <tag>|update <tag>|remove|stop]", "error");
          return;
        }
        try {
          const url = await startUi(ctx.cwd, await getAgentDir());
          ctx.ui.notify(`bmad-ui is running at ${url}`, "info");
        } catch (error) {
          ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
        }
        return;
      }

      if (
        extra.length ||
        (["install", "update"].includes(action) && !tag) ||
        (["status", "tags", "remove", "stop"].includes(action) && tag)
      ) {
        ctx.ui.notify("Usage: /omp:bmad-ui [start|status|tags|install <tag>|update <tag>|remove|stop]", "error");
        return;
      }
      if (action === "stop") {
        await stopUi();
        ctx.ui.notify("bmad-ui stopped.", "info");
        return;
      }
      if (!["status", "tags", "install", "update", "remove"].includes(action)) {
        ctx.ui.notify("Usage: /omp:bmad-ui [start|status|tags|install <tag>|update <tag>|remove|stop]", "error");
        return;
      }

      try {
        if (action === "install" || action === "update" || action === "remove") await stopUi();
        const message = await manageBmadUi(
          action as "status" | "tags" | "install" | "update" | "remove",
          tag,
          await getAgentDir(),
        );
        ctx.ui.notify(message, "info");
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : String(error), "error");
      }
    },
  });

  pi.registerCommand("omp:bmad-ui-stop", {
    description: "Stop the BMAD UI started by this session",
    handler: async (_args, ctx) => {
      if (ctx.agent.kind !== "main") return;
      await stopUi();
      ctx.ui.notify("bmad-ui stopped.", "info");
    },
  });

  registerBmadProfileCommands(
    pi as unknown as Parameters<typeof registerBmadProfileCommands>[0],
    async () => getAgentDir(),
  );
  pi.on("session_shutdown", async (_event, ctx) => {
    if (ctx.agent.kind === "main") await stopUi();
  });
}
