import { isPathInside } from "./worktrees"

/** A file's VCS status; compatible with the client's `VcsFileStatus`, with the counts optional for old payloads. */
export interface VcsFileStatusLike {
  file: string
  status: "added" | "deleted" | "modified"
  additions?: number
  deletions?: number
}

/** A file's change summary with the counts filled in. */
export interface FileChange {
  status: "added" | "deleted" | "modified"
  additions: number
  deletions: number
}

/** The change of every file, keyed by the path the VCS reported. A repeated file keeps its last entry. */
export function statusMap(files: readonly VcsFileStatusLike[]): Map<string, FileChange> {
  const changes = new Map<string, FileChange>()
  for (const file of files) {
    changes.set(file.file, {
      status: file.status,
      additions: file.additions ?? 0,
      deletions: file.deletions ?? 0,
    })
  }
  return changes
}

/** Totals of a change list: files per status and summed line counts. */
export function aggregate(files: readonly VcsFileStatusLike[]): {
  added: number
  deleted: number
  modified: number
  additions: number
  deletions: number
} {
  const summary = { added: 0, deleted: 0, modified: 0, additions: 0, deletions: 0 }
  for (const file of files) {
    if (file.status === "added") summary.added += 1
    else if (file.status === "deleted") summary.deleted += 1
    else summary.modified += 1
    summary.additions += file.additions ?? 0
    summary.deletions += file.deletions ?? 0
  }
  return summary
}

function segments(path: string): string[] {
  return path.split(/[\\/]+/).filter((segment) => segment !== "")
}

/**
 * The path of `absolute` relative to `root`, with forward slashes and the original spelling of the remaining
 * segments, or undefined when `absolute` lies outside `root`. Equal paths give an empty string. Neither `.` nor
 * `..` segments are resolved.
 */
export function relativePath(root: string, absolute: string): string | undefined {
  if (root === "" || absolute === "") return undefined
  if (!isPathInside(root, absolute)) return undefined
  const rootSegments = segments(root)
  const absoluteSegments = segments(absolute)
  if (absoluteSegments.length < rootSegments.length) return undefined
  return absoluteSegments.slice(rootSegments.length).join("/")
}

