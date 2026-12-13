/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { GraphEdge } from "./layout"
import { buildGraph, graphIssues } from "./layout"
import type { RoadmapStage } from "./model"

function stage(id: string, extra: Partial<RoadmapStage> = {}): RoadmapStage {
  return { id, title: id, status: "planned", order: 0, updatedAt: "t", ...extra }
}

function placed(graph: ReturnType<typeof buildGraph>): [string, number, number][] {
  return graph.nodes.map((node) => [node.stage.id, node.layer, node.row])
}

function kind(graph: ReturnType<typeof buildGraph>, kind: GraphEdge["kind"]): GraphEdge[] {
  return graph.edges.filter((edge) => edge.kind === kind)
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
