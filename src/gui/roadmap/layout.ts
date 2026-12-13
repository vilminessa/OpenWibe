/**
 * The roadmap's graph layout: stages become nodes placed in layers (columns) by their dependencies, joined by the
 * edges a graph view draws. Pure functions over the parsed stages; nothing here reads time, state or the DOM.
 */
import type { RoadmapStage } from "./model"
import { sortStages } from "./progress"

/** One stage card's width in the graph. */
export const NODE_W = 148
/** One stage card's height in the graph. */
export const NODE_H = 32
/** The gap between two layers along the flow axis. */
export const LAYER_GAP = 48
/** The gap between two rows across the flow axis. */
export const ROW_GAP = 10

/** The direction the graph flows: layers left to right, or top to bottom. */
export type GraphOrientation = "horizontal" | "vertical"

/** A node's rectangle on the graph canvas, before any padding around the graph. */
export interface NodeBox {
  x: number
  y: number
  width: number
  height: number
}

/** The card and gap sizes a placement uses; every field falls back to the defaults above. */
export interface NodeMetrics {
  nodeWidth?: number
  nodeHeight?: number
  layerGap?: number
  rowGap?: number
}

/** The smallest bend a curve keeps, so an edge between close nodes still reads as a curve. */
const MIN_BEND = 16

/** How many barycenter sweeps the row ordering runs, alternating top-down and bottom-up. */
const SWEEPS = 4

/** One stage placed on the graph: its layer (column) and its row inside that layer. */
export interface GraphNode {
  stage: RoadmapStage
  layer: number
  row: number
}

/**
 * One edge of the graph: `depends` is an explicit dependency of a stage on another, drawn solid; `sequence` is the
 * implicit order of neighbouring stages of one phase, drawn dashed.
 */
export interface GraphEdge {
  from: string
  to: string
  kind: "depends" | "sequence"
}

/** A laid-out roadmap: its nodes, its edges, and the size of the grid they fill. */
export interface RoadmapGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** How many layers (columns) the graph uses; 0 for an empty roadmap. */
  layers: number
  /** The largest number of nodes in one layer; 0 for an empty roadmap. */
  rows: number
}

/** A stage's dependencies that the roadmap defines, without duplicates, in the order they are declared. */
function dependenciesOf(stage: RoadmapStage, ids: ReadonlySet<string>): string[] {
  const seen = new Set<string>()
  const dependencies: string[] = []
  for (const id of stage.dependsOn ?? []) {
    if (!ids.has(id) || seen.has(id)) continue
    seen.add(id)
    dependencies.push(id)
  }
  return dependencies
}

/** A stage's phase, with an empty phase read as none, as the stage list groups it. */
function phaseOf(stage: RoadmapStage): string | undefined {
  return stage.phase === "" ? undefined : stage.phase
}

/**
 * Places every stage in a layer: a stage sits one layer after its deepest dependency, and a root sits in layer 0.
 * The walk is Kahn's algorithm, so a cycle cannot make it loop: the stages it never reaches wait on a dependency
 * that waits on them, and they share layer 0 instead, where `graphIssues` reports them.
 */
function layoutLayers(
  ordered: readonly RoadmapStage[],
  dependencies: ReadonlyMap<string, readonly string[]>,
): Map<string, number> {
  const layers = new Map<string, number>()
  const pending = new Map<string, number>()
  const dependents = new Map<string, string[]>()
  for (const stage of ordered) {
    layers.set(stage.id, 0)
    pending.set(stage.id, dependencies.get(stage.id)?.length ?? 0)
    dependents.set(stage.id, [])
  }
  for (const stage of ordered) {
    for (const dependency of dependencies.get(stage.id) ?? []) dependents.get(dependency)?.push(stage.id)
  }

  const queue: string[] = []
  for (const stage of ordered) {
    if (pending.get(stage.id) === 0) queue.push(stage.id)
  }
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index]
    for (const dependent of dependents.get(id) ?? []) {
      layers.set(dependent, Math.max(layers.get(dependent) ?? 0, (layers.get(id) ?? 0) + 1))
      const left = (pending.get(dependent) ?? 0) - 1
      pending.set(dependent, left)
      if (left === 0) queue.push(dependent)
    }
  }

  for (const stage of ordered) {
    if ((pending.get(stage.id) ?? 0) > 0) layers.set(stage.id, 0)
  }
  return layers
}

/**
 * Orders the nodes of every layer to keep edges short and crossing as little as possible: a barycenter sweep, where
 * a node moves to the average row of its neighbours in the adjacent layer (dependencies when sweeping down, the
 * stages depending on it when sweeping up), alternating top-down and bottom-up for a few passes. Ties keep the
 * `sortStages` order, so the result is deterministic; a node with no neighbour in the swept layer goes after the
 * ones that have one, in that same order, which parks isolated stages at the end of their layer.
 */
function orderRows(
  byLayer: Map<number, RoadmapStage[]>,
  dependencies: ReadonlyMap<string, readonly string[]>,
  ordered: readonly RoadmapStage[],
): void {
  const tie = new Map<string, number>()
  ordered.forEach((stage, index) => tie.set(stage.id, index))
  const dependents = new Map<string, string[]>()
  for (const stage of ordered) dependents.set(stage.id, [])
  for (const stage of ordered) {
    for (const dependency of dependencies.get(stage.id) ?? []) dependents.get(dependency)?.push(stage.id)
  }

  let maxLayer = -1
  for (const layer of byLayer.keys()) maxLayer = Math.max(maxLayer, layer)

  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    const downward = sweep % 2 === 0
    const step = downward ? 1 : -1
    const first = downward ? 1 : maxLayer - 1
    const last = downward ? maxLayer : 0
    for (let layer = first; downward ? layer <= last : layer >= last; layer += step) {
      const group = byLayer.get(layer)
      if (group === undefined || group.length < 2) continue
      const reference = byLayer.get(layer - step)
      if (reference === undefined) continue
      const position = new Map<string, number>()
      reference.forEach((stage, index) => position.set(stage.id, index))
      const neighbours = downward ? dependencies : dependents
      const barycenter = new Map<string, number>()
      for (const stage of group) {
        let sum = 0
        let count = 0
        for (const id of neighbours.get(stage.id) ?? []) {
          const at = position.get(id)
          if (at === undefined) continue
          sum += at
          count += 1
        }
        if (count > 0) barycenter.set(stage.id, sum / count)
      }
      group.sort((left, right) => {
        const leftAt = barycenter.get(left.id)
        const rightAt = barycenter.get(right.id)
        if (leftAt === undefined || rightAt === undefined) {
          if (leftAt !== undefined) return -1
          if (rightAt !== undefined) return 1
        } else if (leftAt !== rightAt) {
          return leftAt - rightAt
        }
        return (tie.get(left.id) ?? 0) - (tie.get(right.id) ?? 0)
      })
    }
  }
}

/**
 * Lays the roadmap out as a graph. Nodes are placed in layers by their dependencies and ordered inside each layer
 * by a barycenter sweep, so edges stay short and cross as little as possible; each layer's nodes are numbered by
 * row from that order. A dependency on a stage the roadmap does not define is ignored, so it draws no edge. Inside
 * one phase (stages without a phase count as one group), neighbouring stages in `sortStages` order are joined by a
 * `sequence` edge, unless the later one already depends on the earlier one and the solid edge says it.
 */
export function buildGraph(stages: readonly RoadmapStage[]): RoadmapGraph {
  const ordered = sortStages(stages)
  const ids = new Set(ordered.map((stage) => stage.id))
  const dependencies = new Map<string, string[]>()
  for (const stage of ordered) dependencies.set(stage.id, dependenciesOf(stage, ids))
  const layers = layoutLayers(ordered, dependencies)

  const byLayer = new Map<number, RoadmapStage[]>()
  for (const stage of ordered) {
    const layer = layers.get(stage.id) ?? 0
    const group = byLayer.get(layer)
    if (group === undefined) byLayer.set(layer, [stage])
    else group.push(stage)
  }
  orderRows(byLayer, dependencies, ordered)
  const nodes: GraphNode[] = []
  let rows = 0
  let maxLayer = -1
  for (const layer of [...byLayer.keys()].sort((left, right) => left - right)) {
    const group = byLayer.get(layer) ?? []
    rows = Math.max(rows, group.length)
    maxLayer = Math.max(maxLayer, layer)
    group.forEach((stage, row) => nodes.push({ stage, layer, row }))
  }

  const edges: GraphEdge[] = []
  for (const stage of ordered) {
    for (const dependency of dependencies.get(stage.id) ?? []) {
      edges.push({ from: dependency, to: stage.id, kind: "depends" })
    }
  }

  const phases = new Map<string | undefined, RoadmapStage[]>()
  for (const stage of ordered) {
    const phase = phaseOf(stage)
    const group = phases.get(phase)
    if (group === undefined) phases.set(phase, [stage])
    else group.push(stage)
  }
  for (const group of phases.values()) {
    const sequence = sortStages(group)
    for (let index = 0; index + 1 < sequence.length; index += 1) {
      const from = sequence[index]
      const to = sequence[index + 1]
      // A solid edge in either direction already says how these two connect; a dashed one would double it or run backwards.
      const depends = (dependencies.get(to.id) ?? []).includes(from.id)
      const dependsBack = (dependencies.get(from.id) ?? []).includes(to.id)
      if (depends || dependsBack) continue
      edges.push({ from: from.id, to: to.id, kind: "sequence" })
    }
  }

  return { nodes, edges, layers: maxLayer + 1, rows }
}

/**
 * What is wrong with a laid-out graph: the stages caught in a dependency cycle, one message per stage, in node
 * order. An empty list means every dependency edge points from an earlier layer to a later one.
 */
export function graphIssues(graph: RoadmapGraph): string[] {
  const outgoing = new Map<string, string[]>()
  for (const node of graph.nodes) outgoing.set(node.stage.id, [])
  for (const edge of graph.edges) {
    if (edge.kind !== "depends") continue
    outgoing.get(edge.from)?.push(edge.to)
  }
  const issues: string[] = []
  for (const node of graph.nodes) {
    const id = node.stage.id
    const seen = new Set<string>()
    const stack = [...(outgoing.get(id) ?? [])]
    let cyclic = false
    while (stack.length > 0) {
      const next = stack.pop()
      if (next === undefined) continue
      if (next === id) {
        cyclic = true
        break
      }
      if (seen.has(next)) continue
      seen.add(next)
      stack.push(...(outgoing.get(next) ?? []))
    }
    if (cyclic) issues.push(`stage "${id}": dependency cycle`)
  }
  return issues
}

/** Fills in the default metrics: a caller passes only the sizes it wants to override. */
function metricsOf(metrics: NodeMetrics = {}): Required<NodeMetrics> {
  return {
    nodeWidth: metrics.nodeWidth ?? NODE_W,
    nodeHeight: metrics.nodeHeight ?? NODE_H,
    layerGap: metrics.layerGap ?? LAYER_GAP,
    rowGap: metrics.rowGap ?? ROW_GAP,
  }
}

/**
 * Where a node sits: one card step per layer along the flow axis and per row across it. Horizontally layers run
 * left to right and rows top to bottom; vertically the two are swapped, so layers run top to bottom.
 */
export function nodeBox(node: GraphNode, orientation: GraphOrientation, metrics?: NodeMetrics): NodeBox {
  const { nodeWidth, nodeHeight, layerGap, rowGap } = metricsOf(metrics)
  if (orientation === "vertical") {
    return {
      x: node.row * (nodeWidth + rowGap),
      y: node.layer * (nodeHeight + layerGap),
      width: nodeWidth,
      height: nodeHeight,
    }
  }
  return {
    x: node.layer * (nodeWidth + layerGap),
    y: node.row * (nodeHeight + rowGap),
    width: nodeWidth,
    height: nodeHeight,
  }
}

/** The size of the whole graph canvas: the extent of its layers and rows in the chosen orientation. */
export function graphSize(
  graph: RoadmapGraph,
  orientation: GraphOrientation,
  metrics?: NodeMetrics,
): { width: number; height: number } {
  const { nodeWidth, nodeHeight, layerGap, rowGap } = metricsOf(metrics)
  const layersX = graph.layers === 0 ? 0 : graph.layers * nodeWidth + (graph.layers - 1) * layerGap
  const layersY = graph.layers === 0 ? 0 : graph.layers * nodeHeight + (graph.layers - 1) * layerGap
  const rowsX = graph.rows === 0 ? 0 : graph.rows * nodeWidth + (graph.rows - 1) * rowGap
  const rowsY = graph.rows === 0 ? 0 : graph.rows * nodeHeight + (graph.rows - 1) * rowGap
  return orientation === "vertical" ? { width: rowsX, height: layersY } : { width: layersX, height: rowsY }
}

/**
 * The cubic curve from a parent's outgoing edge to a child's incoming edge: right to left centre horizontally,
 * bottom to top centre vertically.
 */
export function edgePath(from: NodeBox, to: NodeBox, orientation: GraphOrientation): string {
  if (orientation === "vertical") {
    const x1 = from.x + from.width / 2
    const y1 = from.y + from.height
    const x2 = to.x + to.width / 2
    const y2 = to.y
    const bend = Math.max(MIN_BEND, Math.abs(y2 - y1) / 2)
    return `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`
  }
  const x1 = from.x + from.width
  const y1 = from.y + from.height / 2
  const x2 = to.x
  const y2 = to.y + to.height / 2
  const bend = Math.max(MIN_BEND, Math.abs(x2 - x1) / 2)
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
}
