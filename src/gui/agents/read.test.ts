/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { readAgentTree } from "./read"
import type { AgentJobLike, AgentSessionLike } from "./tree"

const sessions: AgentSessionLike[] = [
  { id: "root", projectID: "p1" },
  { id: "child", parentID: "root" },
]

describe("readAgentTree", () => {
  test("reads the sessions and jobs into a forest, keeping a root's project", () => {
    const jobsByRoot = new Map<string, readonly AgentJobLike[]>([
      ["root", [{ id: "j1", sessionID: "root", childSessionID: "child", kind: "subagent", status: "running" }]],
    ])
    const tree = readAgentTree({
      sessions,
      jobsByRoot,
      statusOf: (id) => (id === "child" ? "running" : "idle"),
      projectOfRoot: (id) => (id === "root" ? "p1" : undefined),
    })
    expect(tree.roots.map((node) => node.key)).toEqual(["root"])
    expect(tree.roots[0].children.map((node) => node.key)).toEqual(["child"])
    expect(tree.roots[0].projectID).toBe("p1")
    expect(tree.runningSubagents).toBe(1)
  })

  test("drops a job listed under several roots by its id", () => {
    const shared: AgentJobLike = {
      id: "j1",
      sessionID: "root",
      childSessionID: "child",
      kind: "subagent",
      status: "running",
    }
    const tree = readAgentTree({
      sessions,
      jobsByRoot: new Map([
        ["root", [shared]],
        ["child", [shared]],
      ]),
      statusOf: () => "idle",
      projectOfRoot: () => undefined,
    })
    expect(tree.runningSubagents).toBe(1)
    expect(tree.byKey.get("child")?.jobStatus).toBe("running")
  })
})
