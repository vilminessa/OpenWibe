/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { AgentJobLike, AgentSessionLike, AgentStatus, AgentTree } from "./tree"
import {
  activityLabelOf,
  ancestorsOf,
  buildAgentTree,
  compareNodes,
  mergeJob,
  statusOf,
  treeSignature,
  visibleRows,
} from "./tree"

function session(id: string, extra: Partial<AgentSessionLike> = {}): AgentSessionLike {
  return { id, ...extra }
}

function job(
  id: string,
  sessionID: string,
  childSessionID: string | undefined,
  status = "running",
  extra: Partial<AgentJobLike> = {},
): AgentJobLike {
  return { id, sessionID, childSessionID, kind: "subagent", status, ...extra }
}

function build(input: {
  sessions?: AgentSessionLike[]
  jobs?: Record<string, AgentJobLike[]>
  status?: Record<string, "idle" | "running">
  project?: Record<string, string>
}): AgentTree {
  return buildAgentTree({
    sessions: input.sessions ?? [],
    jobsByRoot: new Map(Object.entries(input.jobs ?? {})),
    statusOf: (id) => input.status?.[id] ?? "idle",
    projectOfRoot: (id) => input.project?.[id],
  })
}

describe("statusOf", () => {
  test("a live session or a running job is running, whatever else is known", () => {
    expect(statusOf({ live: true })).toBe("running")
    expect(statusOf({ jobStatus: "running" })).toBe("running")
    expect(statusOf({ live: true, outcome: "failed" })).toBe("running")
  })

  test("maps the outcomes and job statuses by severity", () => {
    const table: Array<[Parameters<typeof statusOf>[0], AgentStatus]> = [
      [{}, "idle"],
      [{ outcome: "succeeded" }, "done"],
      [{ outcome: "failed" }, "error"],
      [{ outcome: "interrupted" }, "cancelled"],
      [{ jobStatus: "done" }, "done"],
      [{ jobStatus: "error" }, "error"],
      [{ jobStatus: "cancelled" }, "cancelled"],
      [{ outcome: "succeeded", jobStatus: "error" }, "error"],
    ]
    for (const [input, expected] of table) expect(statusOf(input)).toBe(expected)
  })
})

describe("mergeJob", () => {
  const node = build({ sessions: [session("root"), session("child", { parentID: "root" })] }).byKey.get("child")!

  test("a running job is not replaced by a later finished one", () => {
    const running = mergeJob(node, job("a", "root", "child", "running", { time: { started: 1 } }))
    const finished = mergeJob(running, job("b", "root", "child", "completed", { time: { started: 5 } }))
    expect(finished.jobStatus).toBe("running")
    expect(finished.status).toBe("running")
  })

  test("between finished jobs the latest start wins", () => {
    const earlier = mergeJob(node, job("a", "root", "child", "completed", { time: { started: 2 } }))
    const later = mergeJob(earlier, job("b", "root", "child", "error", { time: { started: 5 } }))
    expect(later.jobStatus).toBe("error")
    expect(later.status).toBe("error")
  })

  test("keeps the node's worse status when the job finishes well", () => {
    const failed = { ...node, status: "error" as const }
    expect(mergeJob(failed, job("a", "root", "child", "completed")).status).toBe("error")
  })

  test("carries the job's agent, description and times", () => {
    const merged = mergeJob(
      node,
      job("a", "root", "child", "running", { agent: "explore", description: "Search", time: { started: 3 } }),
    )
    expect([merged.agent, merged.description, merged.started]).toEqual(["explore", "Search", 3])
  })
})

describe("buildAgentTree", () => {
  test("builds a primary root with its child and grandchild", () => {
    const tree = build({
      sessions: [
        session("root", { agent: "build", title: "Main" }),
        session("child", { parentID: "root", agent: "explore" }),
        session("grand", { parentID: "child" }),
      ],
    })
    expect(tree.roots.map((node) => node.key)).toEqual(["root"])
    const root = tree.roots[0]
    expect([root.kind, root.agent, root.title]).toEqual(["primary", "build", "Main"])
    expect(root.children[0].key).toBe("child")
    expect(root.children[0].kind).toBe("subagent")
    expect(root.children[0].children[0].key).toBe("grand")
    expect(tree.byKey.size).toBe(3)
    expect(root.subagents).toBe(2)
  })

  test("merges a job listed under several roots once", () => {
    const shared = job("j1", "root1", "child", "running", { time: { started: 1 } })
    const tree = build({
      sessions: [session("root1"), session("root2"), session("child", { parentID: "root1" })],
      jobs: { root1: [shared], root2: [shared] },
    })
    expect(tree.byKey.get("child")?.jobStatus).toBe("running")
    expect(tree.runningSubagents).toBe(1)
  })

  test("creates a placeholder for a child session a job names but the store lacks", () => {
    const tree = build({
      sessions: [session("root")],
      jobs: { root: [job("j1", "root", "ghost", "running")] },
    })
    const ghost = tree.byKey.get("ghost")
    expect(ghost?.missing).toBe(true)
    expect(ghost?.parentID).toBe("root")
    expect(ghost?.kind).toBe("subagent")
    expect(ghost?.status).toBe("running")
    expect(tree.roots[0].children.map((node) => node.key)).toEqual(["ghost"])
  })

  test("chains placeholders under the session that ran their jobs", () => {
    const tree = build({
      sessions: [session("root")],
      jobs: {
        root: [
          job("j1", "root", "a", "running"),
          job("j2", "a", "b", "running"),
        ],
      },
    })
    expect(tree.byKey.get("a")?.parentID).toBe("root")
    expect(tree.byKey.get("b")?.parentID).toBe("a")
    expect(tree.byKey.get("a")?.children.map((node) => node.key)).toEqual(["b"])
  })

  test("lifts a session whose parent is unknown to an orphan root", () => {
    const tree = build({ sessions: [session("child", { parentID: "ghost" })] })
    expect(tree.roots.map((node) => node.key)).toEqual(["child"])
    expect(tree.roots[0].orphan).toBe(true)
  })

  test("breaks a cycle at its smallest key so every node appears once", () => {
    const tree = build({
      sessions: [session("a", { parentID: "b" }), session("b", { parentID: "a" })],
    })
    expect(tree.byKey.size).toBe(2)
    expect(tree.roots.map((node) => node.key)).toEqual(["a"])
    expect(tree.roots[0].children.map((node) => node.key)).toEqual(["b"])
    const seen: string[] = []
    const visit = (node: AgentTree["roots"][number]): void => {
      seen.push(node.key)
      for (const child of node.children) visit(child)
    }
    for (const root of tree.roots) visit(root)
    expect(seen.sort()).toEqual(["a", "b"])
  })

  test("inherits project and directory from the nearest known ancestor", () => {
    const tree = build({
      sessions: [
        session("root", { projectID: "p1", location: { directory: "C:/p1" } }),
        session("child", { parentID: "root" }),
        session("grand", { parentID: "child", location: { directory: "C:/p1/wt" } }),
      ],
    })
    expect(tree.byKey.get("child")?.projectID).toBe("p1")
    expect(tree.byKey.get("child")?.directory).toBe("C:/p1")
    expect(tree.byKey.get("grand")?.directory).toBe("C:/p1/wt")
  })

  test("takes a root's project from the data when the session has none", () => {
    const tree = build({ sessions: [session("root")], project: { root: "p1" } })
    expect(tree.roots[0].projectID).toBe("p1")
  })

  test("counts running nodes and subagents in each subtree", () => {
    const tree = build({
      sessions: [
        session("root"),
        session("child", { parentID: "root" }),
        session("grand", { parentID: "child" }),
      ],
      status: { root: "running", child: "running" },
    })
    const root = tree.byKey.get("root")!
    expect(root.runningTotal).toBe(2)
    expect(root.subagents).toBe(2)
    expect(tree.byKey.get("child")?.runningTotal).toBe(1)
    expect(tree.running).toBe(2)
    expect(tree.runningPrimary).toBe(1)
    expect(tree.runningSubagents).toBe(1)
  })
})

describe("visibleRows", () => {
  const tree = build({
    sessions: [
      session("root"),
      session("child", { parentID: "root" }),
      session("grand", { parentID: "child" }),
      session("other"),
    ],
    status: { grand: "running" },
  })

  test("walks the tree depth-first with guides", () => {
    const rows = visibleRows(tree.roots, { running: true })
    expect(rows.map((row) => row.node.key)).toEqual(["root", "child", "grand"])
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 2])
    // The hidden sibling draws no line: the root is the last kept row of its level.
    expect(rows[1].guides).toEqual([false])
    const both = visibleRows(tree.roots, { current: "grand" })
    // The current branch is raised first; the other root below keeps its ancestor line.
    expect(both.map((row) => row.node.key)).toEqual(["root", "child", "grand", "other"])
    expect(both.find((row) => row.node.key === "child")?.guides).toEqual([true])
  })

  test("a collapsed node hides its children, except on the current path", () => {
    const collapsed = (key: string) => key === "root"
    expect(visibleRows(tree.roots, { collapsed }).map((row) => row.node.key)).toEqual(["other", "root"])
    expect(visibleRows(tree.roots, { collapsed, current: "grand" }).map((row) => row.node.key)).toEqual([
      "root",
      "child",
      "grand",
      "other",
    ])
  })

  test("the running filter keeps branches with running work or the current session", () => {
    expect(visibleRows(tree.roots, { running: true }).map((row) => row.node.key)).toEqual(["root", "child", "grand"])
    expect(visibleRows(tree.roots, { running: true, current: "other" }).map((row) => row.node.key)).toEqual([
      "other",
      "root",
      "child",
      "grand",
    ])
  })

  test("hides an archived branch unless it runs", () => {
    const archived = build({
      sessions: [
        session("old", { time: { archived: 1 } }),
        session("busy", { time: { archived: 1 } }),
      ],
      status: { busy: "running" },
    })
    expect(visibleRows(archived.roots).map((row) => row.node.key)).toEqual(["busy"])
  })

  test("stops below maxDepth", () => {
    const deep = build({
      sessions: ["a", "b", "c", "d", "e", "f"].map((id, index, all) =>
        session(id, index === 0 ? {} : { parentID: all[index - 1] }),
      ),
    })
    expect(visibleRows(deep.roots).map((row) => row.node.key)).toEqual(["a", "b", "c", "d"])
    expect(visibleRows(deep.roots, { maxDepth: 2 }).map((row) => row.node.key)).toEqual(["a", "b"])
  })
})

describe("compareNodes", () => {
  const tree = build({
    sessions: [
      session("idle", { time: { created: 100 }, agent: "build" }),
      session("running", { time: { created: 1 }, agent: "zeta" }),
      session("current", { time: { created: 50 }, agent: "alpha" }),
    ],
    status: { running: "running" },
  })
  const node = (key: string) => tree.byKey.get(key)!

  test("running first, then the current session, then the latest start", () => {
    const sorted = [...tree.roots].sort((a, b) => compareNodes(a, b, "current"))
    expect(sorted.map((entry) => entry.key)).toEqual(["running", "current", "idle"])
  })

  test("orders the same nodes the same way without a current session", () => {
    const sorted = [...tree.roots].sort((a, b) => compareNodes(a, b))
    expect(sorted.map((entry) => entry.key)).toEqual(["running", "idle", "current"])
    expect(compareNodes(node("idle"), node("idle"))).toBe(0)
  })
})

describe("treeSignature", () => {
  test("does not change with tokens or speed, only with structure", () => {
    const base = build({ sessions: [session("root"), session("child", { parentID: "root" })] })
    const richer = build({
      sessions: [
        session("root", { tokens: { input: 99, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } }),
        session("child", { parentID: "root", cost: 3 }),
      ],
    })
    expect(treeSignature(richer.roots)).toBe(treeSignature(base.roots))
    const changed = build({
      sessions: [session("root"), session("child", { parentID: "root" })],
      status: { child: "running" },
    })
    expect(treeSignature(changed.roots)).not.toBe(treeSignature(base.roots))
  })
})

describe("ancestorsOf", () => {
  test("returns the ancestors root first, and stops at an unknown parent", () => {
    const tree = build({
      sessions: [
        session("root"),
        session("child", { parentID: "root" }),
        session("grand", { parentID: "child" }),
      ],
    })
    expect(ancestorsOf(tree.byKey, "grand").map((node) => node.key)).toEqual(["root", "child"])
    expect(ancestorsOf(tree.byKey, "root")).toEqual([])
    expect(ancestorsOf(tree.byKey, "unknown")).toEqual([])
  })
})

describe("activityLabelOf", () => {
  test("labels a directory relative to the root, or by its tail outside it", () => {
    const tree = build({
      sessions: [
        session("root", { location: { directory: "C:/proj" } }),
        session("inside", { parentID: "root", location: { directory: "C:/proj/worktrees/wt-a" } }),
        session("outside", { parentID: "root", location: { directory: "D:/other/deep/dir" } }),
        session("inherited", { parentID: "root" }),
      ],
    })
    expect(activityLabelOf("C:/proj", tree.byKey.get("inside")!)).toBe("worktrees/wt-a")
    expect(activityLabelOf("C:/proj", tree.byKey.get("outside")!)).toBe("deep/dir")
    // A child without its own directory inherits the root's, so it reads as the root itself.
    expect(activityLabelOf("C:/proj", tree.byKey.get("inherited")!)).toBe("proj")
    const lonely = build({ sessions: [session("lonely")] })
    expect(activityLabelOf("C:/proj", lonely.byKey.get("lonely")!)).toBeUndefined()
  })
})
