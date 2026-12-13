import type { TokenLike } from "./tokens"
import { addTokens, EMPTY_TOKENS } from "./tokens"

/** A session as the stats read it; compatible with the client's `SessionInfo`. */
export interface StatsSession {
  id: string
  parentID?: string
  projectID?: string
  location?: { directory?: string }
  tokens?: TokenLike
  cost?: number
}

/** A session's subtree summed: its own usage and cost plus every descendant's, and the sessions it covers. */
export interface SessionTotals {
  tokens: TokenLike
  cost: number
  /** How many sessions the subtree covers, this one included. */
  sessions: number
}

/**
 * Sums the token usage and cost of every session's subtree, keyed by session id. The tree is walked once, in
 * post-order over `parentID`, so each session contributes to each of its ancestors exactly once and a child is never
 * counted twice. A session whose parent is not in the list starts its own tree, and a malformed parent loop is
 * visited once instead of forever. Sessions without usage contribute zeros.
 */
export function sessionTotals(sessions: readonly StatsSession[]): Map<string, SessionTotals> {
  const byID = new Map<string, StatsSession>()
  for (const session of sessions) if (!byID.has(session.id)) byID.set(session.id, session)
  const childrenOf = new Map<string, string[]>()
  for (const session of byID.values()) {
    const parentID = session.parentID
    if (parentID === undefined || !byID.has(parentID)) continue
    const children = childrenOf.get(parentID)
    if (children === undefined) childrenOf.set(parentID, [session.id])
    else children.push(session.id)
  }
  const totals = new Map<string, SessionTotals>()
  const visited = new Set<string>()
  const walk = (rootID: string): void => {
    // An explicit stack keeps a deep chain of sessions from overflowing the call stack.
    const stack: Array<{ id: string; next: number }> = [{ id: rootID, next: 0 }]
    visited.add(rootID)
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]
      const children = childrenOf.get(frame.id) ?? []
      if (frame.next < children.length) {
        const child = children[frame.next]
        frame.next += 1
        if (!visited.has(child)) {
          visited.add(child)
          stack.push({ id: child, next: 0 })
        }
        continue
      }
      stack.pop()
      const session = byID.get(frame.id)
      if (session === undefined) continue
      let tokens = session.tokens ?? EMPTY_TOKENS
      let cost = session.cost ?? 0
      let sessions = 1
      for (const child of children) {
        const childTotals = totals.get(child)
        if (childTotals === undefined) continue
        tokens = addTokens(tokens, childTotals.tokens)
        cost += childTotals.cost
        sessions += childTotals.sessions
      }
      totals.set(frame.id, { tokens, cost, sessions })
    }
  }
  for (const session of byID.values()) {
    const parentID = session.parentID
    if (parentID !== undefined && byID.has(parentID)) continue
    if (!visited.has(session.id)) walk(session.id)
  }
  // Sessions left in a parent loop belong to no root; walking them keeps every session in the result.
  for (const session of byID.values()) if (!visited.has(session.id)) walk(session.id)
  return totals
}

/**
 * The sessions a stats total starts from: those without a parent, or whose parent is not in the store. Their
 * subtrees cover every session exactly once.
 */
export function topSessions(sessions: readonly StatsSession[]): string[] {
  const ids = new Set<string>()
  for (const session of sessions) ids.add(session.id)
  const roots: string[] = []
  const seen = new Set<string>()
  for (const session of sessions) {
    if (seen.has(session.id)) continue
    seen.add(session.id)
    if (session.parentID !== undefined && ids.has(session.parentID)) continue
    roots.push(session.id)
  }
  return roots
}
