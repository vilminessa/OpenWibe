/** One commit the graph lays out: its hash and the hashes of its parents, as git lists them. */
export interface LaneCommit {
  readonly hash: string
  readonly parents: readonly string[]
}

/**
 * A line crossing one row's box.
 * - `pass`: a lane that continues from the row's top to its bottom.
 * - `in`: the row's commit, from the top edge to its dot.
 * - `out`: the row's commit, from its dot to the bottom edge (its first parent).
 * - `merge`: another lane waiting for this commit, curving from the top into the dot.
 * - `branch`: another parent, curving from the dot out to the bottom.
 */
export type LaneSegment =
  | { readonly kind: "pass"; readonly lane: number }
  | { readonly kind: "in"; readonly lane: number }
  | { readonly kind: "out"; readonly lane: number }
  | { readonly kind: "merge"; readonly from: number; readonly to: number }
  | { readonly kind: "branch"; readonly from: number; readonly to: number }

/** One commit's place in the graph: its lane, its color, and the lines crossing its row. */
export interface LaneRow {
  readonly lane: number
  readonly color: number
  readonly segments: readonly LaneSegment[]
}

/** A laid-out history: one row per commit, and the widest lane count any row needs. */
export interface LaneGraph {
  readonly rows: readonly LaneRow[]
  readonly maxLanes: number
}

/** The lane palette: a lane's color is its index modulo this length. */
export const LANE_COLORS = [
  "#4e79a7",
  "#f28e2b",
  "#e15759",
  "#76b7b2",
  "#59a14f",
  "#edc948",
  "#b07aa1",
  "#ff9da7",
] as const

/**
 * Lays commits out in lanes, newest first. Each active lane waits for one hash; a commit takes the leftmost lane
 * waiting for it (or a free lane for a tip), its first parent continues in that lane, and its other parents join an
 * existing lane or take free ones. A commit whose hash several lanes wait for merges them into its own.
 *
 * Lane indices never move once assigned, so two rows draw the same lane at the same x, and a `pass` spans the row's
 * full height: the lines join between rows without a gap.
 */
export function layoutLanes(commits: readonly LaneCommit[]): LaneGraph {
  const lanes: (string | undefined)[] = []
  const rows: LaneRow[] = []
  let maxLanes = 0

  for (const commit of commits) {
    const before = [...lanes]

    // The commit shows in the leftmost lane waiting for it; a tip (no child listed yet) takes a free lane.
    let lane = lanes.indexOf(commit.hash)
    if (lane === -1) {
      lane = lanes.indexOf(undefined)
      if (lane === -1) lane = lanes.length
    }

    const incoming: number[] = []
    for (let index = 0; index < before.length; index++) {
      if (before[index] === commit.hash) incoming.push(index)
    }

    // Joined lanes end at this commit; the commit's own lane starts again from its parents.
    for (const index of incoming) lanes[index] = undefined
    const [first, ...rest] = commit.parents
    if (first !== undefined) lanes[lane] = first
    const branches: { from: number; to: number }[] = []
    for (const parent of rest) {
      const existing = lanes.indexOf(parent)
      if (existing === lane) continue
      if (existing !== -1) {
        branches.push({ from: lane, to: existing })
        continue
      }
      let free = lanes.indexOf(undefined)
      if (free === -1) free = lanes.length
      lanes[free] = parent
      branches.push({ from: lane, to: free })
    }

    const segments: LaneSegment[] = []
    for (let index = 0; index < before.length; index++) {
      if (before[index] !== undefined && !incoming.includes(index)) segments.push({ kind: "pass", lane: index })
    }
    for (const index of incoming) {
      if (index !== lane) segments.push({ kind: "merge", from: index, to: lane })
    }
    if (incoming.includes(lane)) segments.push({ kind: "in", lane })
    if (first !== undefined) segments.push({ kind: "out", lane })
    for (const branch of branches) segments.push({ kind: "branch", from: branch.from, to: branch.to })

    while (lanes.length > 0 && lanes[lanes.length - 1] === undefined) lanes.pop()
    maxLanes = Math.max(maxLanes, before.length, lanes.length)
    rows.push({ lane, color: lane % LANE_COLORS.length, segments })
  }

  return { rows, maxLanes }
}
