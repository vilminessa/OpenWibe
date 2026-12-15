import type { Plugin } from "@opencode/plugin/gui"
import type { ChildProcess } from "node:child_process"
import { execFile, spawn } from "node:child_process"
import { stat } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import type { GraphPage } from "./contract"
import { GitLog } from "./contract"
import { clampLimit, clampSkip, failureMessage, logArgs, parseLog } from "./log"
import type { PushStatus } from "./pushed"
import { createPushMatcher, parseUpstreamTrack, remoteArgs, remoteIsPattern, withPushStatus } from "./pushed"

/** Git must answer within this time: a hung repository or a slow network path must not hold the window. */
const TIMEOUT_MS = 10_000

/** A fetch talks to the network, so it gets more room than a local read. */
const FETCH_TIMEOUT_MS = 15_000

/** Push state is a nicety: a slow remote listing is stopped rather than delaying the page. */
const PUSH_TIMEOUT_MS = 3_000

/** Room for a page of commits; subjects and author names are small, but a huge page still fits. */
const MAX_BUFFER = 8 * 1024 * 1024

/**
 * The environment of a fetch: no terminal prompt, no credential dialog, no lazy object fetch, and an ssh that
 * fails fast instead of waiting for a passphrase or a dead host. It is read when a fetch runs, never at module
 * load: the same bundle is evaluated in the window, where `process` does not exist.
 */
function fetchEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    GCM_INTERACTIVE: "never",
    GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=5",
  }
}

/** The options of a fetch: interactive credentials off, and a slow transfer abandoned instead of hanging. */
const FETCH_OPTIONS = [
  "-c",
  "credential.interactive=false",
  "-c",
  "http.lowSpeedLimit=1000",
  "-c",
  "http.lowSpeedTime=10",
]

/** One git run's result: its output, and the failure when it did not exit cleanly. */
interface GitOutput {
  readonly stdout: string
  readonly stderr: string
  readonly failure: Error | null
}

/** A git run stopped by its timeout or by the caller, rather than by git itself. */
class StoppedError extends Error {
  constructor(
    readonly reason: "timeout" | "abort",
    message: string,
  ) {
    super(message)
    this.name = "StoppedError"
  }
}

/**
 * Runs git with an argument list and no shell, so directories, remotes and refs reach it unchanged and are never
 * interpreted by a shell. Resolves on every outcome: a failure is part of the result, not a rejection.
 */
function runGit(
  args: readonly string[],
  timeout: number,
  signal: AbortSignal,
  env?: NodeJS.ProcessEnv,
): Promise<GitOutput> {
  return new Promise((resolve) => {
    execFile(
      "git",
      args,
      {
        encoding: "utf8",
        timeout,
        maxBuffer: MAX_BUFFER,
        windowsHide: true,
        signal,
        ...(env === undefined ? {} : { env }),
      },
      (failure, stdout, stderr) => resolve({ stdout, stderr, failure }),
    )
  })
}

/**
 * Kills a git process and its children. A fetch's ssh or git-remote-https helper is a grandchild and would
 * otherwise keep the pipes open: on Windows taskkill walks the tree, elsewhere the child leads its own process
 * group and the group is killed.
 */
function killTree(child: ChildProcess): void {
  const pid = child.pid
  if (pid === undefined) return
  if (process.platform === "win32") {
    spawn("taskkill", ["/T", "/F", "/PID", String(pid)], { windowsHide: true, stdio: "ignore" }).on("error", () => {})
    return
  }
  try {
    process.kill(-pid, "SIGKILL")
  } catch {
    child.kill("SIGKILL")
  }
}

/**
 * Runs one git command to completion with its output collected, killing the whole process tree when the timeout
 * or the caller stops it. Resolves on every outcome, like `runGit`.
 */
function runProcess(
  args: readonly string[],
  timeout: number,
  signal: AbortSignal,
  env: NodeJS.ProcessEnv,
): Promise<GitOutput> {
  return new Promise((resolve) => {
    let stdout = ""
    let stderr = ""
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const child = spawn("git", args, {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      // A process group is what lets the kill below reach the helpers too.
      detached: process.platform !== "win32",
      env,
    })
    const finish = (failure: Error | null): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      signal.removeEventListener("abort", abort)
      child.stdout?.removeAllListeners()
      child.stderr?.removeAllListeners()
      resolve({ stdout, stderr, failure })
    }
    const stop = (failure: Error): void => {
      killTree(child)
      finish(failure)
    }
    const abort = (): void => stop(new StoppedError("abort", "git was stopped"))
    // Handlers go on right after spawn: without a listener a missing git's "error" would crash the main process.
    child.on("error", (error) => finish(error))
    child.on("close", (code) =>
      finish(code === 0 ? null : new Error(`git exited with code ${code ?? "none"}`)),
    )
    child.stdout?.setEncoding("utf8")
    child.stdout?.on("data", (chunk: string) => {
      if (stdout.length < MAX_BUFFER) stdout += chunk
    })
    child.stderr?.setEncoding("utf8")
    child.stderr?.on("data", (chunk: string) => {
      if (stderr.length < MAX_BUFFER) stderr += chunk
    })
    timer = setTimeout(() => stop(new StoppedError("timeout", `git timed out after ${timeout} ms`)), timeout)
    signal.addEventListener("abort", abort, { once: true })
    // The signal may have aborted between the caller's check and the listener above.
    if (signal.aborted) abort()
  })
}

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

/** The remotes git knows, in its own order; a failed listing means none can be selected. */
async function remotesOf(directory: string, signal: AbortSignal): Promise<string[]> {
  const listed = await runGit(["-C", directory, "remote"], TIMEOUT_MS, signal)
  if (listed.failure !== null) return []
  return listed.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
}

/**
 * When the repository last fetched: the modification time of FETCH_HEAD. `--git-path` resolves it for this
 * checkout, so a linked worktree reads its own record. Undefined when the file is missing.
 */
async function lastFetch(directory: string, signal: AbortSignal): Promise<number | undefined> {
  const named = await runGit(["-C", directory, "rev-parse", "--git-path", "FETCH_HEAD"], TIMEOUT_MS, signal)
  if (named.failure !== null) return undefined
  const name = named.stdout.trim()
  if (name === "") return undefined
  const file = isAbsolute(name) ? name : join(directory, name)
  try {
    const info = await stat(file)
    return Math.floor(info.mtimeMs)
  } catch {
    return undefined
  }
}

/**
 * The tips of one remote's refs, for a remote name that `--remotes=<remote>` would read as a glob. All remote refs
 * are listed and filtered by the exact prefix, because the pattern itself would be ambiguous.
 */
async function remoteTips(directory: string, remote: string, signal: AbortSignal): Promise<string[]> {
  const listed = await runGit(
    ["-C", directory, "for-each-ref", "--format=%(refname)%00%(objectname)", "refs/remotes"],
    TIMEOUT_MS,
    signal,
  )
  if (listed.failure !== null) return []
  const prefix = `refs/remotes/${remote}/`
  const tips = new Set<string>()
  for (const line of listed.stdout.split(/\r?\n/)) {
    const [name, object = ""] = line.split("\x00")
    if (name === undefined || !name.startsWith(prefix) || object === "") continue
    tips.add(object)
  }
  return [...tips]
}

/** The short names of the branches the page shows, so only their tracks are read. */
function branchNames(commits: GraphPage["commits"]): string[] {
  const names = new Set<string>()
  for (const commit of commits) {
    for (const ref of commit.refs) {
      if (ref.kind === "branch" || ref.kind === "head") names.add(ref.name)
    }
  }
  return [...names]
}

/** A branch's divergence from its upstream, shown next to its ref. */
interface BranchTrack {
  readonly ahead?: number
  readonly behind?: number
}

/**
 * The divergence of the page's local branches from their upstreams, keyed by branch name. With a selected remote
 * only branches tracking that remote are kept; a branch whose upstream is gone is left out. Full ref atoms keep
 * the match exact, whatever other branches or remotes share a prefix.
 */
async function branchTracks(
  directory: string,
  selectedRemote: string | undefined,
  names: readonly string[],
  signal: AbortSignal,
): Promise<Map<string, BranchTrack>> {
  const tracks = new Map<string, BranchTrack>()
  if (names.length === 0) return tracks
  const wanted = new Set(names)
  const format =
    "--format=%(refname:lstrip=2)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track)"
  const patterns = names.map((name) => `refs/heads/${name}`)
  const listed = await runGit(["-C", directory, "for-each-ref", format, ...patterns], TIMEOUT_MS, signal)
  if (listed.failure !== null) return tracks
  for (const line of listed.stdout.split(/\r?\n/)) {
    if (line === "") continue
    const [name, remoteName = "", upstreamRef = "", track = ""] = line.split("\x00")
    if (name === undefined || !wanted.has(name)) continue
    if (remoteName === "" || upstreamRef === "") continue
    if (selectedRemote !== undefined && remoteName !== selectedRemote) continue
    const parsed = parseUpstreamTrack(track)
    if (parsed.gone === true) continue
    if (parsed.ahead === undefined && parsed.behind === undefined) {
      // An empty track means the branch and its upstream are level; anything else unparsed is not guessed.
      if (track.trim() !== "") continue
      tracks.set(name, { ahead: 0, behind: 0 })
      continue
    }
    tracks.set(name, { ahead: parsed.ahead, behind: parsed.behind })
  }
  return tracks
}

/** The page's branch refs with their divergence filled in, leaving refs without a track untouched. */
function attachTracks(page: GraphPage, tracks: Map<string, BranchTrack>): GraphPage {
  if (tracks.size === 0) return page
  return {
    ...page,
    commits: page.commits.map((commit) => ({
      ...commit,
      refs: commit.refs.map((ref) => {
        if (ref.kind !== "branch" && ref.kind !== "head") return ref
        const track = tracks.get(ref.name)
        return track === undefined ? ref : { ...ref, ...track }
      }),
    })),
  }
}

/**
 * The push state of a page's commits: a remote hash listing is read as a stream and stopped as soon as every hash
 * of the page is found. The listing is capped by the timeout and follows the caller's signal; an unfinished
 * listing leaves absent hashes unknown rather than unpushed. No shell runs, so nothing can inject a command.
 */
export function remoteStatus(
  revisions: readonly string[],
  hashes: readonly string[],
  signal: AbortSignal,
  spawnGit: typeof spawn = spawn,
  timeout: number = PUSH_TIMEOUT_MS,
): Promise<PushStatus> {
  return new Promise((resolve) => {
    const matcher = createPushMatcher(hashes)
    const child = spawnGit("git", revisions, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] })
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled = false
    const finish = (status: PushStatus): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      signal.removeEventListener("abort", stop)
      child.stdout?.removeAllListeners()
      resolve(status)
    }
    const stop = (): void => {
      child.kill()
      finish(matcher.end(false))
    }
    // Handlers go on right after spawn: without a listener a missing git's "error" would crash the main process.
    child.on("error", () => finish(matcher.end(false)))
    child.on("close", (code) => finish(matcher.end(code === 0)))
    child.stdout?.setEncoding("utf8")
    child.stdout?.on("data", (chunk: string) => {
      matcher.write(chunk)
      if (matcher.done) stop()
    })
    timer = setTimeout(stop, timeout)
    signal.addEventListener("abort", stop, { once: true })
    // The signal may have aborted between spawn and the listener above.
    if (signal.aborted) stop()
  })
}

/** The fetch error to show: a timeout is named as such, else git's fatal/error line, else the last non-empty one. */
function fetchFailureMessage(failure: Error, stderr: string): string {
  if (failure instanceof StoppedError && failure.reason === "timeout") {
    return `git fetch timed out after ${FETCH_TIMEOUT_MS} ms`
  }
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
  const marked = lines.find((line) => /^(fatal|error):/i.test(line))
  return marked ?? lines[lines.length - 1] ?? failure.message
}

/**
 * The main-process half of the graph: provides `GitLog` over the Ipc bridge. Git runs with an argument list and no
 * shell, so the directory and refs cannot inject a command; a failure is returned as the page's `error` field, so
 * the window renders a state instead of an unhandled rejection.
 *
 * A request may also ask for the push view: which commits a remote already has, how far branches diverged from
 * their upstreams, and, when refreshing, a fetch first. Those are extras on the page: a failed fetch or an
 * unfinished remote listing fills a field or leaves one unset, and never fails the history.
 */
export const main: Plugin.MainSetup = (ctx) => {
  ctx.provide(GitLog, {
    log: async (input, caller) => {
      const signal = caller.signal
      const directory = input.directory.trim()
      if (directory === "") {
        return { commits: [], hasMore: false, error: "The directory is empty" }
      }
      const limit = clampLimit(input.limit)
      const skip = clampSkip(input.skip)

      // The remote side first: its list scopes the fetch, the ref decorations and the local-only filter.
      const remotes = await remotesOf(directory, signal)
      if (signal.aborted) return { commits: [], hasMore: false }
      const requested = (input.remote ?? "").trim()
      // Only a listed remote can be selected, and a leading dash can never turn it into an option.
      const selectedRemote =
        requested !== "" && !requested.startsWith("-") && remotes.includes(requested) ? requested : undefined

      let fetchedAt: number | undefined
      let fetchError: string | undefined
      if (input.refresh === true) {
        if (remotes.length > 0) {
          const fetched = await runProcess(
            [
              ...FETCH_OPTIONS,
              "-C",
              directory,
              "fetch",
              "--prune",
              // After `--` the remote is a plain name, even one that looks like an option.
              ...(selectedRemote === undefined ? ["--all"] : ["--", selectedRemote]),
            ],
            FETCH_TIMEOUT_MS,
            signal,
            fetchEnv(),
          )
          if (signal.aborted) return { commits: [], hasMore: false }
          if (fetched.failure === null) fetchedAt = Date.now()
          else {
            fetchError = fetchFailureMessage(fetched.failure, fetched.stderr)
            // A failed fetch must not hide when the repository last fetched.
            fetchedAt = await lastFetch(directory, signal)
            if (signal.aborted) return { commits: [], hasMore: false }
          }
        }
      } else if (remotes.length > 0) {
        fetchedAt = await lastFetch(directory, signal)
        if (signal.aborted) return { commits: [], hasMore: false }
      }

      const extra = {
        remotes,
        hasRemotes: remotes.length > 0,
        ...(selectedRemote === undefined ? {} : { selectedRemote }),
        ...(fetchedAt === undefined ? {} : { fetchedAt }),
        ...(fetchError === undefined ? {} : { fetchError }),
      }

      // A remote name with glob characters cannot go into `--remotes=`: resolve its tips exactly instead.
      const exact =
        selectedRemote !== undefined && remoteIsPattern(selectedRemote)
          ? await remoteTips(directory, selectedRemote, signal)
          : undefined
      if (signal.aborted) return { commits: [], hasMore: false, ...extra }

      const args = logArgs({ directory, all: input.all, limit, skip })
      // `--not --remotes` keeps only commits no remote-tracking ref has; the revision arguments may follow the
      // format options, so the default logArgs order stays untouched.
      if (input.localOnly === true) {
        if (exact === undefined) {
          args.push("--not", selectedRemote === undefined ? "--remotes" : `--remotes=${selectedRemote}`)
        } else if (exact.length > 0) {
          args.push("--not", ...exact)
        }
      }

      const logged = await runGit(args, TIMEOUT_MS, signal)
      const failure = logged.failure
      if (failure !== null) {
        // The window aborted the call: nobody reads the answer, and git was already killed.
        if (signal.aborted) return { commits: [], hasMore: false, ...extra }
        const empty = await unbornHead(directory, signal)
        // An empty history is an empty graph, not an error state.
        if (empty || signal.aborted) return { commits: [], hasMore: false, ...extra }
        return { commits: [], hasMore: false, error: failureMessage(failure, logged.stderr), ...extra }
      }
      if (signal.aborted) return { commits: [], hasMore: false, ...extra }

      const parsed = parseLog(logged.stdout, limit)
      const hashes = parsed.commits.map((commit) => commit.hash)
      const names = branchNames(parsed.commits)
      const tracksPromise =
        remotes.length > 0 && names.length > 0
          ? branchTracks(directory, selectedRemote, names, signal)
          : Promise.resolve(new Map<string, BranchTrack>())
      let statusPromise: Promise<PushStatus | undefined>
      if (remotes.length === 0) {
        statusPromise = Promise.resolve(undefined)
      } else if (input.localOnly === true) {
        // Every commit of a local-only page is outside the remote refs by construction: no listing is needed.
        statusPromise = Promise.resolve({ complete: true, hasRemotes: true, found: new Set() })
      } else if (hashes.length === 0) {
        statusPromise = Promise.resolve(undefined)
      } else if (exact !== undefined && exact.length === 0) {
        // The remote has no refs, so no commit can be attributed to it.
        statusPromise = Promise.resolve({ complete: true, hasRemotes: false, found: new Set() })
      } else {
        const revisions =
          exact === undefined ? remoteArgs(directory, selectedRemote) : ["-C", directory, "rev-list", ...exact]
        statusPromise = remoteStatus(revisions, hashes, signal)
      }
      const [tracks, status] = await Promise.all([tracksPromise, statusPromise])
      if (signal.aborted) return { commits: [], hasMore: false, ...extra }

      const page: GraphPage = attachTracks({ ...parsed, ...extra }, tracks)
      return status === undefined ? page : withPushStatus(page, status)
    },
  })
}
