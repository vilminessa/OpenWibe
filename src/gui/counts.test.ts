/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { CountsData, CountsSession } from "./counts"
import { aggregateProject, OUTSIDE_WORKTREE, readProjectCounts } from "./counts"
import type { SubagentJobLike } from "./subagents"

function job(id: string, status: string, childSessionID?: string, kind = "subagent"): SubagentJobLike {
  return { id, sessionID: "parent", kind, status, childSessionID }
}

function serverData(
  sessions: readonly CountsSession[],
  jobs: Record<string, readonly SubagentJobLike[]>,
): CountsData {
  return {
    session: { list: () => sessions },
    job: { list: (sessionID) => jobs[sessionID] ?? [] },
  }
}

const directories: Record<string, string | undefined> = {
  "child-main": "C:/proj/src",
  "child-nested": "C:/proj/worktrees/wt-a/src",
  "child-other": "C:/proj/worktrees/wt-b",
  "child-outside": "D:/elsewhere",
}

const sessionDirectory = (id: string) => directories[id]

const worktrees = ["C:/proj", "C:/proj/worktrees/wt-a", "C:/proj/worktrees/wt-b"]

describe("aggregateProject", () => {
  test("counts running subagents across sessions", () => {
    const counts = aggregateProject(
      new Map([
        ["s1", [job("j1", "running", "child-main")]],
        ["s2", [job("j2", "running", "child-other")]],
        ["s3", [job("j3", "running", "child-nested")]],
      ]),
      sessionDirectory,
      worktrees,
    )
    expect(counts.total).toBe(3)
  })

  test("files an activity under the most specific nested worktree", () => {
    const counts = aggregateProject(
      new Map([["s1", [job("j1", "running", "child-nested")]]]),
      sessionDirectory,
      worktrees,
    )
    expect([...counts.byWorktree.keys()]).toEqual(["C:/proj/worktrees/wt-a"])
    expect(counts.byWorktree.get("C:/proj/worktrees/wt-a")?.map((activity) => activity.jobID)).toEqual(["j1"])
  })

  test("keeps activities outside every worktree in their own bucket", () => {
    const counts = aggregateProject(
      new Map([
        ["s1", [job("j1", "running", "child-outside"), job("j2", "running", "child-main")]],
        ["s2", [job("j3", "running", "unknown-child")]],
      ]),
      sessionDirectory,
      worktrees,
    )
    expect(counts.total).toBe(3)
    expect(counts.byWorktree.get(OUTSIDE_WORKTREE)?.map((activity) => activity.jobID)).toEqual(["j1", "j3"])
  })

  test("puts everything outside when there are no worktrees", () => {
    const counts = aggregateProject(
      new Map([["s1", [job("j1", "running", "child-main")]]]),
      sessionDirectory,
      [],
    )
    expect(counts.total).toBe(1)
    expect(counts.byWorktree.get(OUTSIDE_WORKTREE)?.length).toBe(1)
  })

  test("does not count finished subagents", () => {
    const counts = aggregateProject(
      new Map([
        [
          "s1",
          [
            job("done", "completed", "child-main"),
            job("failed", "error", "child-main"),
            job("cancelled", "cancelled", "child-main"),
            job("running", "running", "child-main"),
          ],
        ],
      ]),
      sessionDirectory,
      worktrees,
    )
    expect(counts.total).toBe(1)
    expect(counts.byWorktree.get("C:/proj")?.map((activity) => activity.jobID)).toEqual(["running"])
  })

  test("skips other job kinds and childless jobs", () => {
    const counts = aggregateProject(
      new Map([["s1", [job("shell", "running", "child-main", "shell"), job("childless", "running")]]]),
      sessionDirectory,
      worktrees,
    )
    expect(counts.total).toBe(0)
    expect(counts.byWorktree.size).toBe(0)
  })

  test("is empty for an empty map", () => {
    const counts = aggregateProject(new Map(), sessionDirectory, worktrees)
    expect(counts).toEqual({ total: 0, byWorktree: new Map() })
  })

  test("counts a job listed under several sessions once", () => {
    const shared = job("j1", "running", "child-main")
    const counts = aggregateProject(
      new Map([
        ["root", [shared]],
        ["child", [shared]],
      ]),
      sessionDirectory,
      worktrees,
    )
    expect(counts.total).toBe(1)
    expect(counts.byWorktree.get("C:/proj")?.map((activity) => activity.jobID)).toEqual(["j1"])
  })
})

describe("readProjectCounts", () => {
  const project = { worktree: "C:/proj", id: "p1" }

  test("reads root sessions only, since a job list already covers its whole subtree", () => {
    const data = serverData(
      [
        { id: "root", projectID: "p1", location: { directory: "C:/proj" } },
        { id: "child", parentID: "root", projectID: "p1", location: { directory: "C:/proj/wt-a" } },
      ],
      {
        root: [job("j1", "running", "child")],
        child: [job("j1", "running", "child"), job("j2", "running", "child")],
      },
    )
    expect(readProjectCounts(data, project).total).toBe(1)
  })

  test("skips sessions of other projects when the project id is known", () => {
    const data = serverData(
      [
        { id: "mine", projectID: "p1", location: { directory: "C:/proj" } },
        { id: "other", projectID: "p2", location: { directory: "D:/other" } },
      ],
      { mine: [job("j1", "running", "child-main")], other: [job("j2", "running", "child-other")] },
    )
    const counts = readProjectCounts(data, project)
    expect(counts.total).toBe(1)
    expect([...counts.byWorktree.values()].flat().map((activity) => activity.jobID)).toEqual(["j1"])
  })

  test("reads every project's sessions when the project id is unknown", () => {
    const data = serverData(
      [
        { id: "mine", projectID: "p1" },
        { id: "other", projectID: "p2" },
      ],
      { mine: [job("j1", "running", "child-main")], other: [job("j2", "running", "child-other")] },
    )
    expect(readProjectCounts(data, { worktree: "C:/proj" }).total).toBe(2)
  })

  test("is empty when the server has no jobs API", () => {
    expect(readProjectCounts({ session: { list: () => [] } }, project)).toEqual({ total: 0, byWorktree: new Map() })
  })
})
