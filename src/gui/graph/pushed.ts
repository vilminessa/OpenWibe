import type { GraphPage } from "./contract"

/**
 * The argument list that lists every commit reachable from remote-tracking refs, or from one remote's refs.
 * `--remotes=<remote>` narrows the listing to that remote, so push state is answered per remote.
 */
export function remoteArgs(directory: string, remote?: string): string[] {
  const scope = remote === undefined || remote === "" ? "--remotes" : `--remotes=${remote}`
  return ["-C", directory, "rev-list", scope]
}

/**
 * Whether git's `--remotes=<remote>` would read the name as a glob instead of a plain prefix: fnmatch gives `*`,
 * `?`, `[` and `\` a meaning. Such a remote needs its tips resolved exactly and passed to rev-list instead.
 */
export function remoteIsPattern(remote: string): boolean {
  return /[*?[\\]/.test(remote)
}

/** Which of a page's commits a remote has, and whether that answer covers all of them. */
export interface PushStatus {
  /** Whether the listing ended or every wanted hash was found: an absent hash then means "not pushed". */
  readonly complete: boolean
  /** Whether the listing named any commit: without remote-tracking refs there is nothing to compare with. */
  readonly hasRemotes: boolean
  /** The wanted hashes the listing contained. */
  readonly found: ReadonlySet<string>
}

/** Reads a remote hash listing as it streams, collecting the wanted hashes among its lines. */
export interface PushMatcher {
  /** Feeds one stdout chunk; a line split across chunks is joined, and both LF and CRLF end a line. */
  write(chunk: string): void
  /** Whether every wanted hash was found: the caller may stop git. */
  readonly done: boolean
  /**
   * Finalizes the listing and returns its status. `finished` says whether git ended normally: after a kill or a
   * timeout it is false, and an unfound hash stays unknown instead of counting as unpushed.
   */
  end(finished?: boolean): PushStatus
}

/**
 * A matcher over one page's hashes. Only the wanted hashes are kept, so even a long remote history costs no
 * memory: lines are compared as they arrive and dropped. An empty wanted set is done at once.
 */
export function createPushMatcher(hashes: Iterable<string>): PushMatcher {
  const wanted = new Set(hashes)
  const found = new Set<string>()
  let partial = ""
  let sawLine = false
  let status: PushStatus | undefined

  const take = (line: string): void => {
    const hash = line.trim()
    if (hash === "") return
    sawLine = true
    if (wanted.has(hash)) found.add(hash)
  }

  return {
    write(chunk) {
      if (status !== undefined) return
      partial += chunk
      let end = partial.indexOf("\n")
      while (end !== -1) {
        take(partial.slice(0, end))
        partial = partial.slice(end + 1)
        end = partial.indexOf("\n")
      }
    },
    get done() {
      return found.size === wanted.size
    },
    end(finished = true) {
      if (status !== undefined) return status
      // A last line without its newline is complete only when git ended normally: a killed stream may have cut
      // a hash in half, and half a hash must not match.
      if (finished) take(partial)
      partial = ""
      status = { complete: finished || found.size === wanted.size, hasRemotes: sawLine, found: new Set(found) }
      return status
    },
  }
}

/**
 * The page with push state applied: a commit the listing found is pushed, and one it did not find is local only
 * when the listing completed over existing remote refs. Otherwise its `pushed` stays as it was (unset from the
 * log), because a cut listing proves nothing. Every other field, the error included, is kept.
 */
export function withPushStatus(page: GraphPage, status: PushStatus): GraphPage {
  const known = status.complete && status.hasRemotes
  if (!known && status.found.size === 0) return page
  return {
    ...page,
    commits: page.commits.map((commit) => {
      const found = status.found.has(commit.hash)
      if (!found && !known) return commit
      return { ...commit, pushed: found }
    }),
  }
}

/** A branch's divergence from its upstream, as for-each-ref's `%(upstream:track)` reports it. */
export interface UpstreamTrack {
  readonly ahead?: number
  readonly behind?: number
  readonly gone?: boolean
}

const COUNT = /^(ahead|behind)\s+(\d+)$/

/**
 * Reads an upstream track string: `[ahead 2, behind 1]`, `ahead 2`, `[behind 3]`, `[gone]`, or the empty string
 * when the branch and its upstream are level. Brackets and spaces are optional, so the same parser handles
 * for-each-ref output with or without them.
 */
export function parseUpstreamTrack(track: string): UpstreamTrack {
  const text = track
    .trim()
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .trim()
  if (text === "") return {}
  if (text === "gone") return { gone: true }
  const result: { ahead?: number; behind?: number } = {}
  for (const part of text.split(",")) {
    const match = COUNT.exec(part.trim())
    if (match === null) continue
    if (match[1] === "ahead") result.ahead = Number(match[2])
    else result.behind = Number(match[2])
  }
  return result
}
