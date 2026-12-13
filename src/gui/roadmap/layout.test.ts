/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { GraphEdge, GraphNode, NodeBox } from "./layout"
import { buildGraph, edgePath, graphIssues, graphSize, nodeBox } from "./layout"
import type { RoadmapStage } from "./model"
import { sortStages } from "./progress"

function stage(id: string, extra: Partial<RoadmapStage> = {}): RoadmapStage {
  return { id, title: id, status: "planned", order: 0, updatedAt: "t", ...extra }
}

function node(id: string, layer: number, row: number): GraphNode {
  return { stage: stage(id), layer, row }
}

/** The numbers of an SVG path, in the order they are written. */
function numbers(path: string): number[] {
  return (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
}

function placed(graph: ReturnType<typeof buildGraph>): [string, number, number][] {
  return graph.nodes.map((node) => [node.stage.id, node.layer, node.row])
}

function kind(graph: ReturnType<typeof buildGraph>, kind: GraphEdge["kind"]): GraphEdge[] {
  return graph.edges.filter((edge) => edge.kind === kind)
}

/** How many pairs of dependency edges cross, counted from the rows of the nodes they join. */
function crossings(graph: ReturnType<typeof buildGraph>): number {
  const row = new Map(graph.nodes.map((node) => [node.stage.id, node.row]))
  const layer = new Map(graph.nodes.map((node) => [node.stage.id, node.layer]))
  const depends = kind(graph, "depends")
  let count = 0
  for (let left = 0; left < depends.length; left += 1) {
    for (let right = left + 1; right < depends.length; right += 1) {
      const a = depends[left]
      const b = depends[right]
      // Only edges spanning the same two layers can cross each other.
      if (layer.get(a.from) !== layer.get(b.from) || layer.get(a.to) !== layer.get(b.to)) continue
      const aFrom = row.get(a.from) ?? 0
      const aTo = row.get(a.to) ?? 0
      const bFrom = row.get(b.from) ?? 0
      const bTo = row.get(b.to) ?? 0
      if ((aFrom - bFrom) * (aTo - bTo) < 0) count += 1
    }
  }
  return count
}

/** The crossings of the plain layout that just stacks each layer in `sortStages` order, for comparison. */
function sortedCrossings(stages: readonly RoadmapStage[], graph: ReturnType<typeof buildGraph>): number {
  const layer = new Map(graph.nodes.map((node) => [node.stage.id, node.layer]))
  const rows = new Map<number, number>()
  const nodes: GraphNode[] = []
  for (const stage of sortStages(stages)) {
    const at = layer.get(stage.id) ?? 0
    const row = rows.get(at) ?? 0
    rows.set(at, row + 1)
    nodes.push({ stage, layer: at, row })
  }
  return crossings({ ...graph, nodes })
}

describe("buildGraph", () => {
  test("is empty for an empty roadmap", () => {
    expect(buildGraph([])).toEqual({ nodes: [], edges: [], layers: 0, rows: 0 })
  })

  test("places an isolated stage in the first layer and row", () => {
    const graph = buildGraph([stage("a")])
    expect(placed(graph)).toEqual([["a", 0, 0]])
    expect(graph.edges).toEqual([])
    expect(graph.layers).toBe(1)
    expect(graph.rows).toBe(1)
  })

  test("layers a chain one stage after another", () => {
    const graph = buildGraph([
      stage("a", { order: 0 }),
      stage("b", { order: 1, dependsOn: ["a"] }),
      stage("c", { order: 2, dependsOn: ["b"] }),
    ])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["b", 1, 0],
      ["c", 2, 0],
    ])
    expect(graph.layers).toBe(3)
    expect(graph.rows).toBe(1)
    expect(graph.edges).toEqual([
      { from: "a", to: "b", kind: "depends" },
      { from: "b", to: "c", kind: "depends" },
    ])
  })

  test("layers a diamond by the longest path, with two rows in the middle", () => {
    const graph = buildGraph([
      stage("a", { order: 0 }),
      stage("b", { order: 1, dependsOn: ["a"] }),
      stage("c", { order: 2, dependsOn: ["a"] }),
      stage("d", { order: 3, dependsOn: ["b", "c"] }),
    ])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["b", 1, 0],
      ["c", 1, 1],
      ["d", 2, 0],
    ])
    expect(graph.layers).toBe(3)
    expect(graph.rows).toBe(2)
    expect(kind(graph, "depends")).toEqual([
      { from: "a", to: "b", kind: "depends" },
      { from: "a", to: "c", kind: "depends" },
      { from: "b", to: "d", kind: "depends" },
      { from: "c", to: "d", kind: "depends" },
    ])
  })

  test("keeps independent roots in one layer, stacked in rows", () => {
    const graph = buildGraph([stage("a", { order: 0 }), stage("b", { order: 1 })])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["b", 0, 1],
    ])
    expect(graph.layers).toBe(1)
    expect(graph.rows).toBe(2)
  })

  test("orders rows of a layer by sortStages", () => {
    const graph = buildGraph([
      stage("planned", { status: "planned", order: 0 }),
      stage("working", { status: "in_progress", order: 9 }),
    ])
    expect(placed(graph)).toEqual([
      ["working", 0, 0],
      ["planned", 0, 1],
    ])
  })

  test("reorders a layer so dependency edges stop crossing", () => {
    // In sortStages order the two edges C->B and D->A cross: B sits below A while C sits above D.
    const stages = [
      stage("a", { order: 0 }),
      stage("b", { order: 1 }),
      stage("c", { order: 2, dependsOn: ["b"] }),
      stage("d", { order: 3, dependsOn: ["a"] }),
    ]
    const graph = buildGraph(stages)
    const rows = new Map(graph.nodes.map((node) => [node.stage.id, node.row]))
    expect(sortedCrossings(stages, graph)).toBe(1)
    expect(crossings(graph)).toBe(0)
    expect(rows.get("d")).toBe(0)
    expect(rows.get("c")).toBe(1)
  })

  test("lays the same stages out the same way every time", () => {
    const stages = [
      stage("a", { order: 0 }),
      stage("b", { order: 1 }),
      stage("c", { order: 2, dependsOn: ["b"] }),
      stage("d", { order: 3, dependsOn: ["a"] }),
    ]
    expect(buildGraph(stages)).toEqual(buildGraph(stages))
    // sortStages is a total order, so the order of the input array does not leak into the layout either.
    expect(buildGraph([...stages].reverse())).toEqual(buildGraph(stages))
  })

  test("keeps isolated stages at the end of their layer", () => {
    const graph = buildGraph([
      stage("loner", { order: 0 }),
      stage("a", { order: 1 }),
      stage("b", { order: 2, dependsOn: ["a"] }),
      stage("other", { order: 3 }),
    ])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["loner", 0, 1],
      ["other", 0, 2],
      ["b", 1, 0],
    ])
  })

  test("ignores a dependency on a stage the roadmap does not define", () => {
    const graph = buildGraph([stage("a", { dependsOn: ["ghost"] })])
    expect(graph.edges).toEqual([])
    expect(placed(graph)).toEqual([["a", 0, 0]])
    expect(graphIssues(graph)).toEqual([])
  })

  test("reads a repeated dependency once", () => {
    const graph = buildGraph([stage("a"), stage("b", { dependsOn: ["a", "a"] })])
    expect(kind(graph, "depends")).toEqual([{ from: "a", to: "b", kind: "depends" }])
  })

  test("does not hang on a cycle: its stages share layer 0 and are reported", () => {
    const graph = buildGraph([
      stage("a", { order: 0, dependsOn: ["b"] }),
      stage("b", { order: 1, dependsOn: ["a"] }),
    ])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["b", 0, 1],
    ])
    expect(graph.layers).toBe(1)
    expect(graphIssues(graph)).toEqual(['stage "a": dependency cycle', 'stage "b": dependency cycle'])
  })

  test("puts a stage after a cycle in layer 0 too and does not report it as cyclic", () => {
    const graph = buildGraph([
      stage("a", { order: 0, dependsOn: ["b"] }),
      stage("b", { order: 1, dependsOn: ["a"] }),
      stage("c", { order: 2, dependsOn: ["a"] }),
    ])
    expect(placed(graph)).toEqual([
      ["a", 0, 0],
      ["b", 0, 1],
      ["c", 0, 2],
    ])
    expect(graphIssues(graph)).toEqual(['stage "a": dependency cycle', 'stage "b": dependency cycle'])
  })

  test("reports a stage depending on itself", () => {
    const graph = buildGraph([stage("a", { dependsOn: ["a"] })])

    expect(placed(graph)).toEqual([["a", 0, 0]])
    expect(graphIssues(graph)).toEqual(['stage "a": dependency cycle'])
  })

  test("chains the neighbours of one phase with sequence edges", () => {
    const graph = buildGraph([
      stage("a", { order: 0, phase: "build" }),
      stage("b", { order: 1, phase: "build" }),
      stage("c", { order: 2, phase: "build" }),
    ])
    expect(graph.edges).toEqual([
      { from: "a", to: "b", kind: "sequence" },
      { from: "b", to: "c", kind: "sequence" },
    ])
  })

  test("chains stages without a phase as one group", () => {
    const graph = buildGraph([stage("a", { order: 0 }), stage("b", { order: 1 })])
    expect(graph.edges).toEqual([{ from: "a", to: "b", kind: "sequence" }])
  })

  test("draws no sequence edge between different phases", () => {
    const graph = buildGraph([
      stage("a", { order: 0, phase: "one" }),
      stage("b", { order: 1, phase: "two" }),
    ])
    expect(graph.edges).toEqual([])
  })

  test("skips a sequence edge the explicit dependency already draws", () => {
    const graph = buildGraph([
      stage("a", { order: 0, phase: "build" }),
      stage("b", { order: 1, phase: "build", dependsOn: ["a"] }),
    ])
    expect(graph.edges).toEqual([{ from: "a", to: "b", kind: "depends" }])
  })

  test("draws no sequence edge backwards when the earlier stage depends on the later one", () => {
    const graph = buildGraph([
      stage("a", { order: 0, phase: "build", dependsOn: ["b"] }),
      stage("b", { order: 1, phase: "build" }),
    ])
    expect(graph.edges).toEqual([{ from: "b", to: "a", kind: "depends" }])
  })

  test("keeps the sequence of a phase while its stages also have other dependencies", () => {
    const graph = buildGraph([
      stage("root"),
      stage("a", { order: 0, phase: "build", dependsOn: ["root"] }),
      stage("b", { order: 1, phase: "build", dependsOn: ["root"] }),
    ])
    expect(kind(graph, "sequence")).toEqual([{ from: "a", to: "b", kind: "sequence" }])
    const layers = new Map(graph.nodes.map((node) => [node.stage.id, node.layer]))
    expect(layers.get("root")).toBe(0)
    expect(layers.get("a")).toBe(1)
    expect(layers.get("b")).toBe(1)
  })
})

describe("graphIssues", () => {
  test("is empty for a graph without cycles", () => {
    expect(graphIssues(buildGraph([stage("a"), stage("b", { dependsOn: ["a"] })]))).toEqual([])
    expect(graphIssues(buildGraph([]))).toEqual([])
  })
})

describe("nodeBox", () => {
  test("steps right and down by layer and row horizontally", () => {
    expect(nodeBox(node("a", 0, 0), "horizontal")).toEqual({ x: 0, y: 0, width: 148, height: 32 })
    expect(nodeBox(node("a", 2, 3), "horizontal")).toEqual({
      x: 2 * (148 + 48),
      y: 3 * (32 + 10),
      width: 148,
      height: 32,
    })
  })

  test("swaps the axes vertically", () => {
    expect(nodeBox(node("a", 0, 0), "vertical")).toEqual({ x: 0, y: 0, width: 148, height: 32 })
    expect(nodeBox(node("a", 2, 3), "vertical")).toEqual({
      x: 3 * (148 + 10),
      y: 2 * (32 + 48),
      width: 148,
      height: 32,
    })
  })

  test("is monotonic along each axis in both orientations", () => {
    for (const orientation of ["horizontal", "vertical"] as const) {
      const origin = nodeBox(node("a", 0, 0), orientation)
      const deeper = nodeBox(node("a", 1, 0), orientation)
      const lower = nodeBox(node("a", 0, 1), orientation)
      const both = nodeBox(node("a", 1, 1), orientation)
      const along = orientation === "horizontal" ? "x" : "y"
      const across = orientation === "horizontal" ? "y" : "x"
      expect(deeper[along]).toBeGreaterThan(origin[along])
      expect(deeper[across]).toBe(origin[across])
      expect(lower[across]).toBeGreaterThan(origin[across])
      expect(lower[along]).toBe(origin[along])
      expect(both[along]).toBe(deeper[along])
      expect(both[across]).toBe(lower[across])
    }
  })

  test("takes custom metrics", () => {
    const metrics = { nodeWidth: 100, nodeHeight: 20, layerGap: 10, rowGap: 5 }
    expect(nodeBox(node("a", 2, 3), "horizontal", metrics)).toEqual({
      x: 2 * 110,
      y: 3 * 25,
      width: 100,
      height: 20,
    })
    expect(nodeBox(node("a", 2, 3), "vertical", metrics)).toEqual({
      x: 3 * 105,
      y: 2 * 30,
      width: 100,
      height: 20,
    })
  })
})

describe("graphSize", () => {
  test("is empty for an empty roadmap in both orientations", () => {
    expect(graphSize(buildGraph([]), "horizontal")).toEqual({ width: 0, height: 0 })
    expect(graphSize(buildGraph([]), "vertical")).toEqual({ width: 0, height: 0 })
  })

  test("is one card for a single stage", () => {
    const graph = buildGraph([stage("a")])
    expect(graphSize(graph, "horizontal")).toEqual({ width: 148, height: 32 })
    expect(graphSize(graph, "vertical")).toEqual({ width: 148, height: 32 })
  })

  test("counts layers along the axis and rows across it", () => {
    const graph = buildGraph([stage("a"), stage("b", { dependsOn: ["a"] }), stage("c", { dependsOn: ["a"] })])
    expect(graph.layers).toBe(2)
    expect(graph.rows).toBe(2)
    expect(graphSize(graph, "horizontal")).toEqual({ width: 2 * 148 + 48, height: 2 * 32 + 10 })
    expect(graphSize(graph, "vertical")).toEqual({ width: 2 * 148 + 10, height: 2 * 32 + 48 })
  })

  test("grows in width horizontally and in height vertically as layers are added", () => {
    const small = buildGraph([stage("a")])
    const chain = buildGraph([stage("a"), stage("b", { dependsOn: ["a"] })])
    expect(graphSize(chain, "horizontal").width).toBeGreaterThan(graphSize(small, "horizontal").width)
    expect(graphSize(chain, "horizontal").height).toBe(graphSize(small, "horizontal").height)
    expect(graphSize(chain, "vertical").height).toBeGreaterThan(graphSize(small, "vertical").height)
    expect(graphSize(chain, "vertical").width).toBe(graphSize(small, "vertical").width)
  })
})

describe("edgePath", () => {
  const from: NodeBox = { x: 10, y: 20, width: 148, height: 32 }
  const to: NodeBox = { x: 200, y: 90, width: 148, height: 32 }

  test("leaves a parent's right centre and reaches a child's left centre horizontally", () => {
    const values = numbers(edgePath(from, to, "horizontal"))
    expect(values).toHaveLength(8)
    expect(values[0]).toBe(from.x + from.width)
    expect(values[1]).toBe(from.y + from.height / 2)
    expect(values[6]).toBe(to.x)
    expect(values[7]).toBe(to.y + to.height / 2)
    // The control points bend forward, so the curve leaves and enters the boxes straight.
    expect(values[2]).toBeGreaterThan(values[0])
    expect(values[4]).toBeLessThan(values[6])
  })

  test("leaves a parent's bottom centre and reaches a child's top centre vertically", () => {
    const values = numbers(edgePath(from, to, "vertical"))
    expect(values).toHaveLength(8)
    expect(values[0]).toBe(from.x + from.width / 2)
    expect(values[1]).toBe(from.y + from.height)
    expect(values[6]).toBe(to.x + to.width / 2)
    expect(values[7]).toBe(to.y)
    expect(values[3]).toBeGreaterThan(values[1])
    expect(values[5]).toBeLessThan(values[7])
  })

  test("keeps a minimum bend between close boxes", () => {
    const close: NodeBox = { ...from, x: from.x + from.width + 1 }
    const values = numbers(edgePath(from, close, "horizontal"))
    expect(values[2]).toBe(values[0] + 16)
  })
})
