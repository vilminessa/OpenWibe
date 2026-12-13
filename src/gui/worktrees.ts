/**
 * Normalizes a path for comparison: forward slashes, collapsed duplicate separators, no trailing separator
 * (except for a root), and lower case.
 *
 * Case is folded for every path rather than only on win32: the desktop app is used on Windows, where
 * directories match case-insensitively, and the renderer has no reliable way to ask the OS for its platform.
 * Folding keeps matching and grouping deterministic in tests and in the app.
 */
export function normalizePath(path: string): string {
  if (path === "") return ""
  const slashed = path.replace(/\\/g, "/")
  const unc = slashed.startsWith("//")
  let normalized = slashed.replace(/\/{2,}/g, "/")
  if (unc && !normalized.startsWith("//")) normalized = `/${normalized}`
  normalized = normalized.toLowerCase()
  if (/^\/+$/.test(normalized)) return "/"
  if (/^[a-z]:\/$/.test(normalized)) return normalized
  return normalized.replace(/\/+$/, "")
}

/**
 * Whether `child` is `parent` or lies under it. Compares normalized paths on segment boundaries, so
 * `C:/a/b` does not contain `C:/a/bc`.
 */
export function isPathInside(parent: string, child: string): boolean {
  const normalizedParent = normalizePath(parent)
  const normalizedChild = normalizePath(child)
  if (normalizedParent === "" || normalizedChild === "") return false
  if (normalizedParent === normalizedChild) return true
  const prefix = normalizedParent.endsWith("/") ? normalizedParent : `${normalizedParent}/`
  return normalizedChild.startsWith(prefix)
}

/**
 * The most specific candidate containing `directory`, in the candidate's own spelling, or undefined when none
 * contains it. With nested worktrees the longest matching prefix wins.
 */
export function matchWorktree(directory: string, candidates: readonly string[]): string | undefined {
  const normalizedDirectory = normalizePath(directory)
  if (normalizedDirectory === "") return undefined
  let match: string | undefined
  let matchLength = -1
  for (const candidate of candidates) {
    const normalizedCandidate = normalizePath(candidate)
    if (normalizedCandidate === "" || !isPathInside(normalizedCandidate, normalizedDirectory)) continue
    if (normalizedCandidate.length > matchLength) {
      match = candidate
      matchLength = normalizedCandidate.length
    }
  }
  return match
}

/** The worktree-related parts of a GUI project, compatible with the API's Project. */
export interface WorktreeSource {
  worktree?: string
  worktrees?: readonly { directory: string }[]
  sandboxes?: readonly string[]
}

/**
 * Every directory the project can run in: the main worktree first, then the listed worktrees, then sandboxes.
 * Duplicates are removed by normalized path while keeping the first spelling and the original order.
 */
export function collectWorktrees(project: WorktreeSource | undefined): string[] {
  if (project === undefined) return []
  const collected: string[] = []
  const seen = new Set<string>()
  const add = (directory: string | undefined): void => {
    if (directory === undefined || directory === "") return
    const key = normalizePath(directory)
    if (key === "" || seen.has(key)) return
    seen.add(key)
    collected.push(directory)
  }
  add(project.worktree)
  for (const worktree of project.worktrees ?? []) add(worktree.directory)
  for (const sandbox of project.sandboxes ?? []) add(sandbox)
  return collected
}
