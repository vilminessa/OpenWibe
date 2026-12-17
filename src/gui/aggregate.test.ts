/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { Data } from "@opencode/client/solid"
import type { SubagentActivity } from "./subagents"
import { mockSolidClient } from "./test-solid"

const solid = await mockSolidClient()
const { createAggregate, projectFromGlobal, provideAggregate, usageFromProjects, useAggregate } = await import("./aggregate")

interface FakeSession {
  id: string
  parentID?: string
  projectID?: string
  location?: { directory?: string }
  tokens?: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }
  cost?: number
}

interface FakeJob {
  id: string
  sessionID: string
  kind: string
  status: string
  childSessionID?: string
  command?: string
  time?: { started?: number }
}

interface FakeProject {
  id: string
  canonical: string
  sandboxes?: string[]
}

/** A server store as the aggregate reads it; omitted stores stand for an older server without them. */
function fakeData(input: {
  sessions?: FakeSession[]
  jobs?: Record<string, FakeJob[]>
  projects?: FakeProject[]
}): Data {
  const sessions = input.sessions ?? []
  const jobs = input.jobs
  const projects = input.projects
  return {
    session: {
      list: () => sessions,
      get: (id: string) => sessions.find((session) => session.id === id),
    },
    ...(jobs === undefined ? {} : { job: { list: (id: string) => jobs[id] ?? [] } }),
    ...(projects === undefined
      ? {}
      : {
          project: {
            list: () => projects,
            get: (id: string) => projects.find((project) => project.id === id),
          },
        }),
  } as unknown as Data
}

function activity(jobID: string): SubagentActivity {
  return { jobID, parentSessionID: "root", sessionID: "child", status: "running" }
}

function usage(input: number) {
  return { input, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }
}

function withRoot<T>(fn: () => T): T {
  return solid.createRoot((dispose) => {
    try {
      return fn()
    } finally {
      dispose()
    }
  })
}

const global = {
  total: 3,
  byProject: new Map([
    ["p1", { total: 2, byWorktree: new Map([["C:/p1", [activity("a"), activity("b")]]]) }],
    ["p2", { total: 1, byWorktree: new Map([["C:/p2", [activity("c")]]]) }],
  ]),
}

describe("projectFromGlobal", () => {
  test("reads the bucket of a known project id", () => {
    expect(projectFromGlobal(global, { id: "p1" }).total).toBe(2)
  })

  test("is empty for a project id with no bucket", () => {
    expect(projectFromGlobal(global, { id: "p3" }).total).toBe(0)
  })

  test("finds the project by a worktree inside it", () => {
    const paths = new Map([["C:/p1", "p1"]])
    expect(projectFromGlobal(global, { worktree: "C:/p1/src/deep" }, paths).total).toBe(2)
  })

  test("finds the project by a sandbox directory", () => {
    const paths = new Map([["C:/p2", "p2"]])
    expect(projectFromGlobal(global, { worktree: "C:/elsewhere", sandboxes: ["C:/p2/wt"] }, paths).total).toBe(1)
  })

  test("falls back to every project when nothing matches, as the unscoped read did", () => {
    expect(projectFromGlobal(global, { worktree: "D:/none" }, new Map()).total).toBe(3)
    expect(projectFromGlobal(global, undefined).total).toBe(3)
  })
})

describe("usageFromProjects", () => {
  const total = { tokens: usage(3), cost: 0.3, sessions: 2 }
  const byProject = new Map([["p1", { tokens: usage(2), cost: 0.2, sessions: 1 }]])

  test("reads the bucket of a known project id", () => {
    expect(usageFromProjects(total, byProject, { id: "p1" })).toEqual({
      tokens: usage(2),
      cost: 0.2,
      sessions: 1,
    })
  })

  test("is empty for a project id with no bucket", () => {
    expect(usageFromProjects(total, byProject, { id: "p3" }).sessions).toBe(0)
  })

  test("finds the project by a worktree inside it", () => {
    const paths = new Map([["C:/p1", "p1"]])
    expect(usageFromProjects(total, byProject, { worktree: "C:/p1/src/deep" }, paths).sessions).toBe(1)
  })

  test("falls back to the server total when nothing matches", () => {
    expect(usageFromProjects(total, byProject, { worktree: "D:/none" }, new Map())).toEqual(total)
    expect(usageFromProjects(total, byProject, undefined)).toEqual(total)
  })
})

describe("createAggregate", () => {
  const sessions: FakeSession[] = [
    {
      id: "root1",
      projectID: "p1",
      location: { directory: "C:/p1" },
      tokens: { input: 10, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 1,
    },
    {
      id: "child1",
      parentID: "root1",
      projectID: "p1",
      location: { directory: "C:/p1/wt" },
      tokens: { input: 5, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 0.5,
    },
    {
      id: "root2",
      projectID: "p2",
      location: { directory: "C:/p2" },
      tokens: { input: 2, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 0.2,
    },
    { id: "child2", parentID: "root2", projectID: "p2", location: { directory: "C:/p2" } },
  ]
  const jobs: Record<string, FakeJob[]> = {
    root1: [
      { id: "j1", sessionID: "root1", kind: "subagent", status: "running", childSessionID: "child1" },
      { id: "s1", sessionID: "child1", kind: "shell", status: "running", command: "bun test", time: { started: 5 } },
    ],
    root2: [{ id: "j2", sessionID: "root2", kind: "subagent", status: "running", childSessionID: "child2" }],
  }
  const projects: FakeProject[] = [
    { id: "p1", canonical: "C:/p1", sandboxes: ["C:/p1/wt"] },
    { id: "p2", canonical: "C:/p2" },
  ]

  test("counts agents, tokens and shells from one snapshot, per project and by path", () => {
    withRoot(() => {
      const aggregate = createAggregate(() => fakeData({ sessions, jobs, projects }))
      expect(aggregate.global().total).toBe(2)
      expect(aggregate.global().byProject.get("p1")?.total).toBe(1)
      expect(aggregate.project({ id: "p1" }).total).toBe(1)
      expect(aggregate.project({ worktree: "C:/p1/wt/deep" }).total).toBe(1)
      expect(aggregate.tokens().tokens.input).toBe(17)
      expect(aggregate.tokens().cost).toBeCloseTo(1.7)
      expect(aggregate.tokens().sessions).toBe(4)
      expect(aggregate.usage({ id: "p1" }).tokens.input).toBe(15)
      expect(aggregate.usage({ id: "p1" }).cost).toBeCloseTo(1.5)
      expect(aggregate.usage({ id: "p1" }).sessions).toBe(2)
      expect(aggregate.usage({ worktree: "C:/p1/wt/deep" }).tokens.input).toBe(15)
      expect(aggregate.usage({ id: "p2" }).tokens.input).toBe(2)
      expect(aggregate.usage({ id: "missing" }).sessions).toBe(0)
      expect(aggregate.usage(undefined).tokens.input).toBe(17)
      expect(aggregate.shells().map((shell) => shell.jobID)).toEqual(["s1"])
      expect(aggregate.shellsError()).toBe(false)
    })
  })

  test("builds the agent tree from the same snapshot", () => {
    withRoot(() => {
      const aggregate = createAggregate(() => fakeData({ sessions, jobs, projects }))
      const tree = aggregate.agents()
      expect(tree.roots.map((root) => root.key).sort()).toEqual(["root1", "root2"])
      const root1 = tree.byKey.get("root1")
      expect(root1?.kind).toBe("primary")
      expect(root1?.children.map((child) => child.key)).toEqual(["child1"])
      expect(tree.byKey.get("child1")?.kind).toBe("subagent")
      expect(tree.byKey.get("child1")?.status).toBe("running")
      expect(tree.running).toBe(2)
      expect(tree.runningSubagents).toBe(2)
    })
  })

  test("degrades to zeros and all sessions without the jobs and project stores", () => {
    withRoot(() => {
      const aggregate = createAggregate(() => fakeData({ sessions: [{ id: "root", projectID: "p1" }] }))
      expect(aggregate.global()).toEqual({ total: 0, byProject: new Map() })
      expect(aggregate.project({ id: "p1" }).total).toBe(0)
      expect(aggregate.tokens().sessions).toBe(1)
      expect(aggregate.usage(undefined).sessions).toBe(1)
      expect(aggregate.usage({ id: "p1" }).sessions).toBe(1)
      expect(aggregate.shells()).toEqual([])
      expect(aggregate.shellsError()).toBe(false)
    })
  })

  test("reads the session store once per generation", () => {
    let lists = 0
    const source = fakeData({ sessions, jobs, projects })
    const counting = {
      ...source,
      session: {
        ...source.session,
        list: () => {
          lists += 1
          return sessions
        },
      },
    } as unknown as Data
    withRoot(() => {
      const aggregate = createAggregate(() => counting)
      aggregate.global()
      aggregate.global()
      aggregate.tokens()
      aggregate.shells()
      aggregate.project({ id: "p1" })
      // One shared list for the whole snapshot: the counts and the agent tree read it, and later reads hit the memo.
      expect(lists).toBe(1)
    })
  })
})

describe("provideAggregate", () => {
  test("follows each Data generation and drops the old one", () => {
    const running = fakeData({
      sessions: [{ id: "root", projectID: "p1", location: { directory: "C:/p1" } }],
      jobs: { root: [{ id: "j1", sessionID: "root", kind: "subagent", status: "running", childSessionID: "child" }] },
    })
    const idle = fakeData({ sessions: [] })
    let setData: (value: Data | undefined) => void = () => {}
    let stop: () => void = () => {}
    solid.createRoot((dispose) => {
      stop = dispose
      const [data, set] = solid.createSignal<Data | undefined>(running)
      setData = set
      provideAggregate(data)
    })
    expect(useAggregate().global().total).toBe(1)
    setData(idle)
    expect(useAggregate().global().total).toBe(0)
    setData(running)
    expect(useAggregate().global().total).toBe(1)
    setData(undefined)
    expect(useAggregate().global().total).toBe(0)
    stop()
  })
})
