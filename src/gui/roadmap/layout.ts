/**
 * The roadmap's graph layout: stages become nodes placed in layers (columns) by their dependencies, joined by the
 * edges a graph view draws. Pure functions over the parsed stages; nothing here reads time, state or the DOM.
 */
import type { RoadmapStage } from "./model"
import { sortStages } from "./progress"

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
 * Lays the roadmap out as a graph. Nodes are ordered by layer and then by `sortStages`, and each layer's nodes are
 * numbered by row from that order. A dependency on a stage the roadmap does not define is ignored, so it draws no
 * edge. Inside one phase (stages without a phase count as one group), neighbouring stages in `sortStages` order are
 * joined by a `sequence` edge, unless the later one already depends on the earlier one and the solid edge says it.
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
