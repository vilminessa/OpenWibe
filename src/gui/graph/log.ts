import type { GraphCommit, GraphQuery, GraphRef } from "./contract"

/** The most commits one request returns, whatever the window asks for. */
const MAX_LIMIT = 1000

/** The default page size, used when a request carries no usable limit. */
const DEFAULT_LIMIT = 100

/** Git's record separator between commits, and the field separator inside one. */
const RECORD = "\x1e"
const FIELD = "\x00"

/**
 * The one-line format git prints per commit: hash, parents, author, author time, decorations, subject, then the
 * record separator. A subject cannot contain a NUL byte, so the fields split cleanly.
 */
export const PRETTY = "--pretty=format:%H%x00%P%x00%an%x00%at%x00%D%x00%s%x1e"

/** Full ref names in decorations (`refs/heads/main`, not `main`), so a ref's kind reads from its prefix. */
export const DECORATE = "--decorate=full"

/** One page request, as the window sends it: the part of the contract `logArgs` reads. */
export type LogQuery = Pick<GraphQuery, "directory" | "all" | "limit" | "skip">

/** A page of commits: at most `limit` of them, and whether git had more. */
export interface LogPage {
  readonly commits: GraphCommit[]
  readonly hasMore: boolean
}

/** A positive whole page size, capped: a window cannot ask for an unbounded log. */
export function clampLimit(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LIMIT
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(value)))
}

/** A non-negative whole offset. */
export function clampSkip(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.floor(value))
}

/**
 * The argument list of one log read. Every part is its own argument, so a directory with spaces, quotes or shell
 * characters reaches git unchanged and is never interpreted by a shell.
 */
export function logArgs(query: LogQuery): string[] {
  return [
    "-C",
    query.directory,
    "log",
    query.all ? "--all" : "HEAD",
    "--date-order",
    "-n",
    String(clampLimit(query.limit) + 1),
    "--skip",
    String(clampSkip(query.skip)),
    DECORATE,
    PRETTY,
  ]
}

/** One decoration as a ref: `tag: ` and the `refs/...` prefixes become a short name and a kind. */
function parseRef(decoration: string): GraphRef {
  if (decoration === "HEAD") return { name: "HEAD", kind: "head" }
  if (decoration.startsWith("tag: ")) {
    return { name: decoration.slice("tag: ".length).replace(/^refs\/tags\//, ""), kind: "tag" }
  }
  if (decoration.startsWith("refs/heads/")) return { name: decoration.slice("refs/heads/".length), kind: "branch" }
  if (decoration.startsWith("refs/remotes/")) {
    return { name: decoration.slice("refs/remotes/".length), kind: "remote" }
  }
  if (decoration.startsWith("refs/tags/")) return { name: decoration.slice("refs/tags/".length), kind: "tag" }
  return { name: decoration.replace(/^refs\//, ""), kind: "other" }
}

/**
 * A commit's decorations as refs: `HEAD -> refs/heads/main, tag: refs/tags/v1` reads as HEAD on `main` and tag
 * `v1`. Reading full names keeps `feature/x` a branch rather than a remote, and a tag apart from a branch.
 */
export function parseRefs(decorations: string): GraphRef[] {
  const refs: GraphRef[] = []
  for (const raw of decorations.split(", ")) {
    const decoration = raw.trim()
    if (decoration === "") continue
    if (decoration.startsWith("HEAD -> ")) {
      refs.push({ ...parseRef(decoration.slice("HEAD -> ".length)), kind: "head" })
      continue
    }
    refs.push(parseRef(decoration))
  }
  return refs
}

/**
 * Parses git's log output into a page. One extra commit was requested, so more than `limit` parsed commits mean
 * git has older ones; they are cut from the page.
 */
export function parseLog(stdout: string, limit: number): LogPage {
  const bounded = clampLimit(limit)
  const commits: GraphCommit[] = []
  for (const record of stdout.split(RECORD)) {
    const entry = record.replace(/^[\r\n]+/, "")
    if (entry === "") continue
    const fields = entry.split(FIELD)
    if (fields.length < 6) continue
    const [hash, parents, author, time, refs, ...subject] = fields
    const trimmed = hash.trim()
    if (trimmed === "") continue
    const seconds = Number(time)
    commits.push({
      hash: trimmed,
      parents: parents.split(" ").filter((parent) => parent !== ""),
      author,
      time: Number.isFinite(seconds) ? seconds : 0,
      refs: parseRefs(refs),
      subject: subject.join(FIELD),
    })
  }
  return { commits: commits.slice(0, bounded), hasMore: commits.length > bounded }
}

/** The message shown for a failed git run: git's own first line of stderr, else the error's message. */
export function failureMessage(error: Error, stderr: string): string {
  const line = stderr
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part !== "")
  return line ?? error.message
}
