import type { StatsSession } from "./session-totals"
import { sessionTotals, topSessions } from "./session-totals"
import type { ShellActivity, ShellJobLike } from "./shells"
import { aggregateShells } from "./shells"
import type { TokenLike } from "./tokens"
import { addTokens, EMPTY_TOKENS } from "./tokens"

/** The parts of the server's synced data the stats read. The client's `Data` satisfies it. */
export interface StatsData {
  session: {
    list(): readonly StatsSession[]
    /** One loaded session, undefined when it is not in the store; `SessionInfo` when it is. */
    get?(id: string): StatsSession | undefined
  }
  job?: { list(sessionID: string): readonly ShellJobLike[] }
}

/**
 * Sums the token usage and cost of every session reachable from a root. Only root trees are walked, each with its
 * whole subtree already summed once, so a child shared by no two roots is never counted twice. A malformed parent
 * loop has no root, so its sessions are left out. `sessions` is how many sessions the totals cover. A server that
 * reports no usage yields zeros.
 */
export function readTokenStats(
  data: StatsData,
  sessions: readonly StatsSession[] = data.session.list(),
): { tokens: TokenLike; cost: number; sessions: number } {
  const totals = sessionTotals(sessions)
  let tokens = EMPTY_TOKENS
  let cost = 0
  let count = 0
  for (const rootID of topSessions(sessions)) {
    const entry = totals.get(rootID)
    if (entry === undefined) continue
    tokens = addTokens(tokens, entry.tokens)
    cost += entry.cost
    count += entry.sessions
  }
  return { tokens, cost, sessions: count }
}

/**
 * The running shell commands of the server. Each root's job list already covers its subtree, and the aggregation
 * dedupes across roots. A command carries the project of the root session that listed it. A server without the jobs
 * API has none.
 */
export function readShellStats(
  data: StatsData,
  sessions: readonly StatsSession[] = data.session.list(),
): ShellActivity[] {
  const jobs = data.job
  if (jobs === undefined || typeof jobs.list !== "function") return []
  const projectBySession = new Map<string, string | undefined>()
  for (const session of sessions) projectBySession.set(session.id, session.projectID)
  const jobsByRoot = new Map<string, readonly ShellJobLike[]>()
  for (const rootID of topSessions(sessions)) {
    const list = jobs.list(rootID)
    if (list.length > 0) jobsByRoot.set(rootID, list)
  }
  return aggregateShells(
    jobsByRoot,
    (sessionID) => data.session.get?.(sessionID)?.location?.directory,
    (rootID) => projectBySession.get(rootID),
  )
}
