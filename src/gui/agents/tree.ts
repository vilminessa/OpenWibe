import { treeChildGuides, worktreeLabel } from "../panel/rows"
import type { TokenLike } from "../stats/tokens"
import { isPathInside } from "../worktrees"

/**
 * The agent tree: primary sessions (roots) with their subagents under them, built from the synced sessions and the
 * subagent jobs. The model is pure: it reads plain values and returns plain nodes, so a view decides how to render it.
 */

/** A session as the tree reads it; compatible with the client's `SessionInfo`, with every field but the id optional. */
export interface AgentSessionLike {
  id: string
  parentID?: string
  projectID?: string
  agent?: string
  title?: string
  model?: { providerID: string; modelID: string }
  cost?: number
  tokens?: TokenLike
  outcome?: "succeeded" | "failed" | "interrupted"
  time?: { created?: number; updated?: number; busy?: number; idle?: number; archived?: number }
  location?: { directory?: string }
}

/** A job as the tree reads it; compatible with the client's `JobSubagent`, open to older payloads. */
export interface AgentJobLike {
  id: string
  sessionID: string
  childSessionID?: string
  kind: string
  status: string
  agent?: string
  description?: string
  time?: { started?: number; completed?: number }
}

/** How an agent stands: running now, waiting, finished well, failed or stopped. */
export type AgentStatus = "running" | "idle" | "done" | "error" | "cancelled"

/** A session without a parent is a primary agent; one with a parent is a subagent. */
export type AgentKind = "primary" | "subagent"

/**
 * One node of the agent tree. It holds no volatile metrics (tokens, speed): a leaf reads those from the stores, so a
 * token tick does not rebuild the tree.
 */
export interface AgentNode {
  /** The map key, the session id (a placeholder is keyed by the child session id it stands for). */
  key: string
  sessionID: string
  parentID?: string
  projectID?: string
  kind: AgentKind
  agent?: string
  title?: string
  description?: string
  /** `providerID/modelID`, when the session knows its model. */
  model?: string
  status: AgentStatus
  /** The session itself runs now (as the session store's status says). */
  live: boolean
  /** The status the merged subagent job gave the node, if any. */
  jobStatus?: AgentStatus
  started?: number
  updated?: number
  completed?: number
  directory?: string
  /** A placeholder: a job named a child session the session store does not have. */
  missing: boolean
  /** The node's parent is not known, so it was lifted to a root. */
  orphan: boolean
  archived: boolean
  children: readonly AgentNode[]
  /** Running nodes in this node's subtree, itself included. */
  runningTotal: number
  /** Subagent nodes in this node's subtree, itself included. */
  subagents: number
}

/** The whole forest and its running totals. */
export interface AgentTree {
  roots: readonly AgentNode[]
  byKey: ReadonlyMap<string, AgentNode>
  /** Every running node, primary and subagent. */
  running: number
  runningSubagents: number
  runningPrimary: number
}

/** What `buildAgentTree` reads: the sessions, the jobs per root, the live status and the project of a root. */
export interface AgentTreeInput {
  sessions: readonly AgentSessionLike[]
  jobsByRoot: ReadonlyMap<string, readonly AgentJobLike[]>
  statusOf: (id: string) => "idle" | "running"
  projectOfRoot: (id: string) => string | undefined
}

/** An empty tree, also the fallback when the server's data has no jobs API. */
export function emptyAgentTree(): AgentTree {
  return { roots: [], byKey: new Map(), running: 0, runningSubagents: 0, runningPrimary: 0 }
}

/** The priority of a status: a lower rank wins when two statuses are merged. */
const RANK: Record<AgentStatus, number> = { running: 0, error: 1, cancelled: 2, done: 3, idle: 4 }

/** A job's status as the tree names it, or undefined for an unknown one. */
function jobStatus(status: string): AgentStatus | undefined {
  switch (status) {
    case "running":
      return "running"
    case "completed":
      return "done"
    case "error":
      return "error"
    case "cancelled":
      return "cancelled"
    default:
      return undefined
  }
}

/**
 * The status of an agent from what is known about it. Running wins over everything (the session is live or its job
 * runs), then a failure, a cancellation, a success, and otherwise idle.
 */
export function statusOf(value: {
  live?: boolean
  jobStatus?: AgentStatus
  outcome?: "succeeded" | "failed" | "interrupted"
}): AgentStatus {
  if (value.live === true || value.jobStatus === "running") return "running"
  if (value.outcome === "failed" || value.jobStatus === "error") return "error"
  if (value.outcome === "interrupted" || value.jobStatus === "cancelled") return "cancelled"
  if (value.outcome === "succeeded" || value.jobStatus === "done") return "done"
  return "idle"
}

/** Whether a new job should replace the one a node already merged: a running job wins, else the later started. */
function jobWins(next: AgentStatus, job: AgentJobLike, node: AgentNode): boolean {
  const current = node.jobStatus
  if (current === undefined) return true
  if (current === "running" && next !== "running") return false
  if (next === "running" && current !== "running") return true
  return (job.time?.started ?? Number.NEGATIVE_INFINITY) > (node.started ?? Number.NEGATIVE_INFINITY)
}

/**
 * Merges one subagent job into a node: its status, agent, description, start and completion. A job that loses to the
 * node's current one (a finished job after a running one, or an earlier start) leaves the node as it is.
 */
export function mergeJob(node: AgentNode, job: AgentJobLike): AgentNode {
  const next = jobStatus(job.status)
  if (next === undefined || !jobWins(next, job, node)) return node
  const jobStatusValue = RANK[next] < RANK[node.jobStatus ?? "idle"] ? next : node.jobStatus
  const status = statusOf({ live: node.live, jobStatus: jobStatusValue })
  // A session's own outcome may be worse than the job's status: keep the more important of the two.
  const merged = RANK[status] <= RANK[node.status] ? status : node.status
  return {
    ...node,
    jobStatus: jobStatusValue,
    agent: node.agent ?? job.agent,
    description: node.description ?? job.description,
    started: job.time?.started ?? node.started,
    completed: job.time?.completed ?? node.completed,
    status: merged,
  }
}

/** Whether a node's subtree holds a session. */
function contains(node: AgentNode, id: string | undefined): boolean {
  if (id === undefined) return false
  if (node.key === id) return true
  return node.children.some((child) => contains(child, id))
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Display order of two nodes: running first, then the current session (and its branch), then the latest start or
 * update, then the agent name, then the key. The last key makes the order total.
 */
export function compareNodes(a: AgentNode, b: AgentNode, current?: string): number {
  const aRunning = a.status === "running" ? 0 : 1
  const bRunning = b.status === "running" ? 0 : 1
  if (aRunning !== bRunning) return aRunning - bRunning
  if (current !== undefined) {
    const aCurrent = contains(a, current)
    const bCurrent = contains(b, current)
    if (aCurrent !== bCurrent) return aCurrent ? -1 : 1
    if (a.key === current && b.key !== current) return -1
    if (b.key === current && a.key !== current) return 1
  }
  const aTime = a.started ?? a.updated ?? 0
  const bTime = b.started ?? b.updated ?? 0
  if (aTime !== bTime) return bTime - aTime
  const byAgent = compareStrings(a.agent ?? "", b.agent ?? "")
  if (byAgent !== 0) return byAgent
  return compareStrings(a.key, b.key)
}

/** The siblings in display order, with the current session's branch raised above the rest. */
function orderNodes(nodes: readonly AgentNode[], current?: string): AgentNode[] {
  return [...nodes].sort((a, b) => {
    if (current !== undefined) {
      const aCurrent = contains(a, current)
      const bCurrent = contains(b, current)
      if (aCurrent !== bCurrent) return aCurrent ? -1 : 1
    }
    return compareNodes(a, b, current)
  })
}

/**
 * Attaches nodes into a forest by their parent key. A node whose parent is not among the nodes becomes a root marked
 * orphan. A cycle is broken at its smallest key, so every node appears exactly once. Children are pushed in the
 * input's order; a caller sorts them afterwards.
 */
export function attachForest(
  nodes: readonly AgentNode[],
  parentOf: (node: AgentNode) => string | undefined,
): { roots: AgentNode[]; byKey: Map<string, AgentNode>; parents: Map<string, string> } {
  const byKey = new Map<string, AgentNode>()
  for (const node of nodes) {
    if (byKey.has(node.key)) continue
    byKey.set(node.key, { ...node, children: [] })
  }
  const parents = new Map<string, string>()
  for (const node of byKey.values()) {
    const parent = parentOf(node)
    if (parent === undefined || parent === node.key) continue
    if (!byKey.has(parent)) {
      // Its parent is not among the nodes: it is lifted to a root, marked so the view can say the tree is partial.
      node.orphan = true
      continue
    }
    parents.set(node.key, parent)
  }
  // Each node has at most one parent, so every cycle is simple: walking up from a node either ends or repeats one.
  // Cut the edge of the smallest key in the cycle, so the result does not depend on where the walk started.
  const settled = new Set<string>()
  for (const start of [...byKey.keys()].sort()) {
    if (settled.has(start)) continue
    const path: string[] = []
    let current: string | undefined = start
    while (current !== undefined && !settled.has(current)) {
      const seenAt = path.indexOf(current)
      if (seenAt !== -1) {
        const cycle = path.slice(seenAt)
        parents.delete([...cycle].sort()[0])
        break
      }
      path.push(current)
      current = parents.get(current)
    }
    for (const key of path) settled.add(key)
  }
  for (const node of byKey.values()) {
    const parent = parents.get(node.key)
    if (parent === undefined) continue
    const target = byKey.get(parent)
    if (target === undefined) continue
    ;(target.children as AgentNode[]).push(node)
  }
  const roots = [...byKey.values()].filter((node) => !parents.has(node.key))
  return { roots, byKey, parents }
}

/** Running counts of a forest or a built tree: every running node, split by kind. */
export function countRunning(input: readonly AgentNode[] | { readonly roots: readonly AgentNode[] }): {
  running: number
  runningSubagents: number
  runningPrimary: number
} {
  const nodes: readonly AgentNode[] = "roots" in input ? input.roots : input
  let running = 0
  let runningSubagents = 0
  let runningPrimary = 0
  const visit = (node: AgentNode): void => {
    if (node.status === "running") {
      running += 1
      if (node.kind === "subagent") runningSubagents += 1
      else runningPrimary += 1
    }
    for (const child of node.children) visit(child)
  }
  for (const node of nodes) visit(node)
  return { running, runningSubagents, runningPrimary }
}

/**
 * Builds the agent forest from the sessions and the subagent jobs. The tree follows sessions by `parentID`; a job
 * lands on the node of its child session, creating a placeholder (keyed by the child id, `missing`) when that session
 * is not loaded yet. Duplicate jobs for one child are merged: a running one wins, else the latest started.
 */
export function buildAgentTree(input: AgentTreeInput): AgentTree {
  const sessions = new Map<string, AgentSessionLike>()
  for (const session of input.sessions) if (!sessions.has(session.id)) sessions.set(session.id, session)
  const nodes = new Map<string, AgentNode>()

  const ensure = (id: string): AgentNode => {
    const existing = nodes.get(id)
    if (existing !== undefined) return existing
    const session = sessions.get(id)
    const parentID = session?.parentID
    const live = session !== undefined && input.statusOf(id) === "running"
    const node: AgentNode = {
      key: id,
      sessionID: id,
      parentID,
      projectID: session?.projectID,
      kind: parentID === undefined ? "primary" : "subagent",
      agent: session?.agent,
      title: session?.title,
      model: session?.model === undefined ? undefined : `${session.model.providerID}/${session.model.modelID}`,
      status: statusOf({ live, outcome: session?.outcome }),
      live,
      started: session?.time?.busy ?? session?.time?.created,
      updated: session?.time?.updated,
      completed: session?.time?.idle,
      directory: session?.location?.directory,
      missing: session === undefined,
      orphan: false,
      archived: session?.time?.archived !== undefined,
      children: [],
      runningTotal: 0,
      subagents: 0,
    }
    nodes.set(id, node)
    return node
  }

  for (const session of sessions.values()) ensure(session.id)

  // One job per child session: the same job is listed under every root of its tree, and several jobs may name one
  // child. A running job wins over a finished one; otherwise the latest start wins.
  const chosen = new Map<string, AgentJobLike>()
  for (const jobs of input.jobsByRoot.values()) {
    for (const job of jobs) {
      if (job.kind !== "subagent" || job.childSessionID === undefined) continue
      const current = chosen.get(job.childSessionID)
      if (current === undefined) {
        chosen.set(job.childSessionID, job)
        continue
      }
      const currentStatus = jobStatus(current.status) ?? "idle"
      const nextStatus = jobStatus(job.status) ?? "idle"
      const currentStarted = current.time?.started ?? Number.NEGATIVE_INFINITY
      const nextStarted = job.time?.started ?? Number.NEGATIVE_INFINITY
      if (currentStatus === "running" && nextStatus !== "running") continue
      if (nextStatus === "running" && currentStatus !== "running") {
        chosen.set(job.childSessionID, job)
        continue
      }
      if (nextStarted > currentStarted) chosen.set(job.childSessionID, job)
    }
  }
  for (const [childID, job] of chosen) {
    const target = ensure(childID)
    // A placeholder hangs under the session that ran its job; a loaded session keeps its own parent.
    const base = target.missing ? { ...target, parentID: job.sessionID, kind: "subagent" as const } : target
    nodes.set(childID, mergeJob(base, job))
  }

  const forest = attachForest([...nodes.values()], (node) => node.parentID)
  const byKey = forest.byKey

  // The closest known ancestor lends its project and directory to a node that has none of its own.
  const inherit = (node: AgentNode, projectID: string | undefined, directory: string | undefined): void => {
    if (node.projectID === undefined && projectID !== undefined) node.projectID = projectID
    if (node.directory === undefined && directory !== undefined) node.directory = directory
    for (const child of node.children) inherit(child, node.projectID, node.directory)
  }
  for (const root of forest.roots) {
    inherit(root, root.projectID ?? input.projectOfRoot(root.sessionID), root.directory)
  }

  // Post-order totals: each node sums its children, which are already done.
  const total = (node: AgentNode): void => {
    for (const child of node.children) total(child)
    let runningTotal = node.status === "running" ? 1 : 0
    let subagents = node.kind === "subagent" ? 1 : 0
    for (const child of node.children) {
      runningTotal += child.runningTotal
      subagents += child.subagents
    }
    node.runningTotal = runningTotal
    node.subagents = subagents
  }
  for (const root of forest.roots) total(root)

  const sort = (node: AgentNode): void => {
    ;(node.children as AgentNode[]).sort((a, b) => compareNodes(a, b))
    for (const child of node.children) sort(child)
  }
  forest.roots.sort((a, b) => compareNodes(a, b))
  for (const root of forest.roots) sort(root)

  return { roots: forest.roots, byKey, ...countRunning(forest.roots) }
}

/** A structural signature of a forest: keys, kinds, statuses and totals, never tokens or speed. */
export function treeSignature(nodes: readonly AgentNode[]): string {
  return nodes.map(signatureOf).join("|")
}

function signatureOf(node: AgentNode): string {
  const flags = `${node.missing ? "m" : ""}${node.orphan ? "o" : ""}${node.archived ? "a" : ""}`
  return `${node.key}:${node.kind}:${node.status}:${node.runningTotal}:${node.subagents}:${flags}[${treeSignature(
    node.children,
  )}]`
}

/** One rendered row of the tree: the node, its depth, the ancestor guides and whether it is the last sibling. */
export interface AgentRow {
  node: AgentNode
  depth: number
  guides: readonly boolean[]
  last: boolean
}

/** How `visibleRows` folds a forest. */
export interface VisibleRowsOptions {
  /** A node whose key is collapsed hides its children, unless they lead to the current session. */
  collapsed?: (key: string) => boolean
  /** Keeps only branches with running work or the current session. */
  running?: boolean
  /** The session to keep in sight: its path is opened and raised. */
  current?: string
  /** The deepest level shown; roots are 0. Defaults to 4. */
  maxDepth?: number
}

/**
 * Flattens a forest into display rows. It walks depth-first in display order, keeping a branch when it has running
 * work or holds the current session (with `running`), skipping archived branches that are neither running nor current,
 * hiding the children of collapsed nodes except on the current path, and stopping below `maxDepth`. The guides are
 * the gutter cells' continuation flags, one per ancestor.
 */
export function visibleRows(roots: readonly AgentNode[], options: VisibleRowsOptions = {}): AgentRow[] {
  const maxDepth = options.maxDepth ?? 4
  const rows: AgentRow[] = []
  const walk = (nodes: readonly AgentNode[], guides: readonly boolean[], depth: number): void => {
    if (depth >= maxDepth) return
    const kept = orderNodes(nodes, options.current).filter((node) => {
      const current = contains(node, options.current)
      if (node.archived && node.runningTotal === 0 && !current) return false
      if (options.running === true && node.runningTotal === 0 && !current) return false
      return true
    })
    kept.forEach((node, index) => {
      const last = index === kept.length - 1
      rows.push({ node, depth, guides, last })
      const forced = node.key === options.current || contains(node, options.current)
      if (options.collapsed?.(node.key) === true && !forced) return
      walk(node.children, treeChildGuides(guides, last), depth + 1)
    })
  }
  walk(roots, [], 0)
  return rows
}

/**
 * The ancestors of a session, root first, from the tree's map. Stops at an unknown parent or a repeated one, so a
 * broken parent chain cannot loop.
 */
export function ancestorsOf(byKey: ReadonlyMap<string, AgentNode>, id: string): AgentNode[] {
  const path: AgentNode[] = []
  const seen = new Set<string>([id])
  let parentID = byKey.get(id)?.parentID
  while (parentID !== undefined && !seen.has(parentID)) {
    seen.add(parentID)
    const parent = byKey.get(parentID)
    if (parent === undefined) break
    path.unshift(parent)
    parentID = parent.parentID
  }
  return path
}

/**
 * The worktree or directory an agent runs in, as a row shows it: relative to the project root when the directory lies
 * inside it (the root's own name for the root), the last segments of a directory outside it, and nothing when the
 * directory is unknown.
 */
export function activityLabelOf(root: string, node: AgentNode): string | undefined {
  const directory = node.directory
  if (directory === undefined || directory === "") return undefined
  if (isPathInside(root, directory)) return worktreeLabel(root, directory)
  const segments = directory.split(/[\\/]+/).filter((segment) => segment !== "")
  return segments.slice(-2).join("/")
}
