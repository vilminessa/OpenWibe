import type { Plugin } from "@opencode/plugin/gui"
import { execFile } from "node:child_process"
import { GitLog } from "./contract"
import { clampLimit, clampSkip, failureMessage, logArgs, parseLog } from "./log"

/** Git must answer within this time: a hung repository or a slow network path must not hold the window. */
const TIMEOUT_MS = 10_000

/** Room for a page of commits; subjects and author names are small, but a huge page still fits. */
const MAX_BUFFER = 8 * 1024 * 1024

/**
 * Whether HEAD names no commit yet, so the repository is empty: `git rev-parse --verify HEAD` then exits 1 without a
 * revision, whatever the interface language. Other failures (a missing directory, no repository) exit differently.
 */
function unbornHead(directory: string, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["-C", directory, "rev-parse", "--verify", "--quiet", "HEAD"],
      { encoding: "utf8", timeout: TIMEOUT_MS, windowsHide: true, signal },
      (failure) => {
        if (failure === null) return resolve(false)
        resolve(failure.code === 1)
      },
    )
  })
}

/**
 * The main-process half of the graph: provides `GitLog` over the Ipc bridge. Git runs with an argument list and no
 * shell, so the directory and refs cannot inject a command; a failure is returned as the page's `error` field, so
 * the window renders a state instead of an unhandled rejection.
 */
export const main: Plugin.MainSetup = (ctx) => {
  ctx.provide(GitLog, {
    log: (input, caller) =>
      new Promise((resolve) => {
        const directory = input.directory.trim()
        if (directory === "") {
          resolve({ commits: [], hasMore: false, error: "The directory is empty" })
          return
        }
        const limit = clampLimit(input.limit)
        const args = logArgs({
          directory,
          all: input.all,
          limit,
          skip: clampSkip(input.skip),
        })
        execFile(
          "git",
          args,
          {
            encoding: "utf8",
            timeout: TIMEOUT_MS,
            maxBuffer: MAX_BUFFER,
            windowsHide: true,
            signal: caller.signal,
          },
          (failure, stdout, stderr) => {
            if (failure !== null) {
              // The window aborted the call: nobody reads the answer, and git was already killed.
              if (caller.signal.aborted) {
                resolve({ commits: [], hasMore: false })
                return
              }
              void unbornHead(directory, caller.signal).then((empty) => {
                // An empty history is an empty graph, not an error state.
                if (empty || caller.signal.aborted) resolve({ commits: [], hasMore: false })
                else resolve({ commits: [], hasMore: false, error: failureMessage(failure, stderr) })
              })
              return
            }
            resolve(parseLog(stdout, limit))
          },
        )
      }),
  })
}
