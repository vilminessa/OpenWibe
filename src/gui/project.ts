import type { WorktreeSource } from "./worktrees"

/** A project as the GUI reads it: its worktrees and, when the session knows its project, its id. */
export interface ProjectScope extends WorktreeSource {
  id?: string
}

/** The parts of a mounted session the GUI reads to find its project. */
export interface ProjectSourceSession {
  project?: ProjectScope
  listedProject?: WorktreeSource
  directory: string
}

/**
 * The project a session runs in: the project, else the listed project, else the session's own directory. Only the
 * project itself carries the project's id; the listed project and the directory fallback do not, so callers that
 * scope by project id keep their unscoped behavior there.
 */
export function projectSource(session: ProjectSourceSession): ProjectScope | undefined {
  if (session.project !== undefined) return session.project
  if (session.listedProject !== undefined) return session.listedProject
  if (session.directory !== "") return { worktree: session.directory }
  return undefined
}
