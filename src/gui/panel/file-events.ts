import { entryPath, fileInDirectory } from "./rows"

/**
 * The file fields of a step event, as the git tab reads them: `files` holds the paths a step touched, absolute
 * or relative to the event's `directory` (the directory the step ran in, when the server reports one).
 */
export interface StepEventFiles {
  files?: readonly string[]
  directory?: string
}

/**
 * Whether a step event touched the shown worktree, so its statuses and the open diff are worth refreshing.
 *
 * A step lists its files relative to its own directory, which may be the worktree itself, one of its
 * subdirectories, or a root above it when a nested worktree is selected; an absolute path is checked as is.
 * Paths compare on segment boundaries, resolving `.` and `..`, so a file of a sibling worktree or one that
 * walks out with `..` does not count. Without files there is nothing to attribute, and without a shown
 * worktree nothing to refresh.
 */
export function stepTouchesWorktree(target: string, event: StepEventFiles): boolean {
  if (target === "") return false
  const files = event.files
  if (files === undefined || files.length === 0) return false
  const base = event.directory !== undefined && event.directory !== "" ? event.directory : target
  return files.some((file) => file !== "" && fileInDirectory(target, entryPath(base, file)))
}
