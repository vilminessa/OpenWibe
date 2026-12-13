import type { FileChange } from "../git"
import { relativePath } from "../git"
import { OUTSIDE_WORKTREE } from "../counts"
import type { SubagentActivity } from "../subagents"
import { isPathInside, matchWorktree, normalizePath } from "../worktrees"

export { projectSource } from "../project"
export type { ProjectSourceSession } from "../project"

/**
 * The worktrees known locally followed by the ones the server listed, without duplicates. Duplicates are compared
 * by normalized path and keep the first spelling, so a local worktree is not repeated when the server lists it too.
 */
export function mergeWorktrees(local: readonly string[], listed: readonly string[]): string[] {
  const merged: string[] = []
  const seen = new Set<string>()
  for (const directory of [...local, ...listed]) {
    if (directory === "") continue
    const key = normalizePath(directory)
    if (key === "" || seen.has(key)) continue
    seen.add(key)
    merged.push(directory)
  }
  return merged
}

/**
 * A worktree's path as the panel shows it: relative to the project root with forward slashes, the root's own name
 * for the root itself, and the whole directory when it lies outside the root.
 */
export function worktreeLabel(root: string, directory: string): string {
  const relative = relativePath(root, directory)
  if (relative === undefined) return directory.replace(/\\/g, "/")
  return relative === "" ? entryName(root) : relative
}

/**
 * The worktree or directory an activity runs in, as an agent row shows it: relative to the project root when the
 * directory lies inside it (the root's own name for the root itself), the last segments of a directory outside it,
 * and nothing when the activity's directory is unknown.
 */
export function activityLabel(root: string, activity: SubagentActivity): string | undefined {
  const directory = activity.directory
  if (directory === undefined || directory === "") return undefined
  if (isPathInside(root, directory)) return worktreeLabel(root, directory)
  const segments = directory.split(/[\\/]+/).filter((segment) => segment !== "")
  return segments.slice(-2).join("/")
}

/**
 * The directories a selector offers: the current directory first when no worktree contains it (e.g. a session in a
 * sandbox the project does not list), else just the worktrees.
 */
export function withCurrentWorktree(worktrees: readonly string[], current: string): string[] {
  if (current === "") return [...worktrees]
  if (matchWorktree(current, worktrees) !== undefined) return [...worktrees]
  return [current, ...worktrees]
}

function compare(left: string, right: string): number {
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

/**
 * Activities in display order: by agent, then description, then job id. The last key makes the order total, so
 * equal-looking activities keep a stable order between reads.
 */
export function sortActivities(activities: readonly SubagentActivity[]): SubagentActivity[] {
  return [...activities].sort((left, right) => {
    const byAgent = compare(left.agent ?? "", right.agent ?? "")
    if (byAgent !== 0) return byAgent
    const byDescription = compare(left.description ?? "", right.description ?? "")
    if (byDescription !== 0) return byDescription
    return compare(left.jobID, right.jobID)
  })
}

/**
 * Activities per worktree, each filed under the most specific worktree containing its directory and unmatched ones
 * under `OUTSIDE_WORKTREE`. Every worktree gets a bucket, even an empty one; the outside bucket exists only when
 * something is in it.
 */
export function groupActivities(
  activities: readonly SubagentActivity[],
  worktrees: readonly string[],
): Map<string, SubagentActivity[]> {
  const groups = new Map<string, SubagentActivity[]>()
  for (const worktree of worktrees) groups.set(worktree, [])
  for (const activity of activities) {
    const matched = activity.directory === undefined ? undefined : matchWorktree(activity.directory, worktrees)
    const bucket = matched ?? OUTSIDE_WORKTREE
    const list = groups.get(bucket)
    if (list === undefined) groups.set(bucket, [activity])
    else list.push(activity)
  }
  return groups
}

/**
 * Joins a directory entry's path with the directory it was listed from. Servers report entries either relative to
 * the listed directory or relative to the workspace root; a path that already starts with the base is kept as is.
 */
export function entryPath(base: string, path: string): string {
  const normalizedBase = base.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")
  const slashed = path.replace(/\\/g, "/").replace(/^\.\//, "")
  if (/^[a-zA-Z]:\//.test(slashed) || slashed.startsWith("/")) return slashed
  const normalizedPath = slashed.replace(/^\/+/, "")
  if (normalizedBase === "") return normalizedPath
  if (normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`)) return normalizedPath
  return `${normalizedBase}/${normalizedPath}`
}

/** A directory entry's path relative to the listed directory, resolving an absolute path through `relativePath`. */
export function entryRelative(directory: string, path: string): string {
  const relative = relativePath(directory, path)
  return relative === undefined ? path.replace(/\\/g, "/") : relative
}

/** The last segment of a path, its display name. */
export function entryName(path: string): string {
  const segments = path.split(/[\\/]+/).filter((segment) => segment !== "")
  return segments.length === 0 ? path : segments[segments.length - 1]
}

/**
 * A path as the tree keys it: forward slashes, no `.` segments and no duplicate or trailing separators. A listed
 * directory's `src\gui\` and a joined `src/gui` then name the same node, and expanding it requests `src/gui`.
 */
export function treeEntryPath(path: string): string {
  return path
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".")
    .join("/")
}

/**
 * Changes keyed by normalized path, so a VCS path matches a tree path whatever its separators or case. `matchChange`
 * reads the result.
 */
export function normalizeChanges(changes: ReadonlyMap<string, FileChange>): Map<string, FileChange> {
  const normalized = new Map<string, FileChange>()
  for (const [file, change] of changes) normalized.set(normalizePath(file), change)
  return normalized
}

/** The change of a path in a map from `normalizeChanges`. */
export function matchChange(changes: ReadonlyMap<string, FileChange>, path: string): FileChange | undefined {
  return changes.get(normalizePath(path))
}

/** A directory's summed line counts: the additions and deletions of every changed file under it. */
export interface ChangeTotals {
  additions: number
  deletions: number
}

/**
 * Line totals per directory: every changed file adds its additions and deletions to each of its parent segments
 * (`src/gui/x.ts` counts under `src` and `src/gui`). Keys are normalized like the tree's row paths (forward
 * slashes, lower case, no trailing separator), so a directory row matches whatever spelling the VCS used. A file
 * at the root has no parent and adds no entries.
 */
export function directoryTotals(changes: ReadonlyMap<string, FileChange>): Map<string, ChangeTotals> {
  const totals = new Map<string, ChangeTotals>()
  for (const [file, change] of changes) {
    const segments = normalizePath(file)
      .split("/")
      .filter((segment) => segment !== "" && segment !== ".")
    // The last segment is the file itself; every prefix before it is a directory containing it.
    for (let depth = 1; depth < segments.length; depth += 1) {
      const directory = segments.slice(0, depth).join("/")
      const current = totals.get(directory)
      if (current === undefined) totals.set(directory, { additions: change.additions, deletions: change.deletions })
      else {
        current.additions += change.additions
        current.deletions += change.deletions
      }
    }
  }
  return totals
}

/** The single letter a change shows: A, M or D. */
export function statusLetter(status: FileChange["status"]): "A" | "M" | "D" {
  if (status === "added") return "A"
  if (status === "deleted") return "D"
  return "M"
}

/**
 * The values a change counter shows after an update: the next value, and the previous one while it animates out.
 * There is nothing to animate when the value did not change or was not shown before. A previous value of zero is
 * returned like any other; the counter draws nothing for zero, so it drops that leaving layer itself.
 */
export function deltaTransition(
  previous: number | undefined,
  next: number,
): { shown: number; leaving: number | undefined } {
  if (previous === undefined || previous === next) return { shown: next, leaving: undefined }
  return { shown: next, leaving: previous }
}

/**
 * Whether a change counter must reset instead of animating: the identity of what it counts (a row's path) changed,
 * so its previous value belongs to another item and must not fly out of this one. The first identity is not a reset.
 */
export function shouldReset(previousIdentity: string | undefined, nextIdentity: string): boolean {
  return previousIdentity !== undefined && previousIdentity !== nextIdentity
}

/** One cell of a tree row's gutter: a continuing ancestor line, an empty gap, or the row's own elbow. */
export type TreeCell = "line" | "blank" | "branch" | "last"

/**
 * The gutter cells of a tree row: one per ancestor guide, then the row's own elbow. A guide that continues draws a
 * vertical line, a finished one leaves a gap, and the elbow ends with a corner when the row is its parent's last child.
 */
export function treeCells(guides: readonly boolean[], last: boolean): TreeCell[] {
  return [...guides.map((continues): TreeCell => (continues ? "line" : "blank")), last ? "last" : "branch"]
}

/** The guides a row's children inherit: the row's own ancestors, plus whether the row continues below. */
export function treeChildGuides(guides: readonly boolean[], last: boolean): boolean[] {
  return [...guides, !last]
}

/** How a patch line reads in the diff view. */
export type DiffLineKind = "add" | "delete" | "hunk" | "meta" | "context"

/**
 * The kind of one line of a unified diff: added and removed lines, hunk headers, file headers and other git lines as
 * meta, and everything else as context. File headers are matched with their space so a removed line starting with
 * `--` still reads as removed. The same heuristic makes an added line whose text starts with `++ ` read as a `+++ `
 * header: that is rare enough next to a real header that the header wins.
 */
export function diffLineKind(line: string): DiffLineKind {
  if (line.startsWith("+++ ") || line.startsWith("--- ")) return "meta"
  if (line.startsWith("@@")) return "hunk"
  if (
    line.startsWith("diff ") ||
    line.startsWith("index ") ||
    line.startsWith("new file") ||
    line.startsWith("deleted file") ||
    line.startsWith("rename ") ||
    line.startsWith("similarity ") ||
    line.startsWith("Binary files") ||
    line.startsWith("\\")
  ) {
    return "meta"
  }
  if (line.startsWith("+")) return "add"
  if (line.startsWith("-")) return "delete"
  return "context"
}

/** A patch split into its lines with their kinds; the empty line after the patch's final newline is dropped. */
export function diffLines(patch: string): { kind: DiffLineKind; text: string }[] {
  const lines = patch.split(/\r?\n/)
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
  return lines.map((text) => ({ kind: diffLineKind(text), text }))
}

/** A short message for an unknown thrown value, for inline error states. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message: unknown }).message
    if (typeof message === "string") return message
  }
  return String(error)
}
