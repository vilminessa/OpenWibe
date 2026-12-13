/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { toActivities } from "./subagents"
import type { SubagentJobLike } from "./subagents"

const jobs: SubagentJobLike[] = [
  {
    id: "j1",
    sessionID: "parent",
    kind: "subagent",
    status: "running",
    childSessionID: "child-1",
    agent: "explore",
    description: "Search",
    time: { started: 1_000, completed: 2_000 },
  },
  { id: "j2", sessionID: "parent", kind: "subagent", status: "completed", childSessionID: "child-2", agent: "plan" },
  { id: "j3", sessionID: "parent", kind: "subagent", status: "error", childSessionID: "child-3" },
  { id: "j4", sessionID: "parent", kind: "subagent", status: "running" },
  { id: "j5", sessionID: "parent", kind: "shell", status: "running", childSessionID: "child-5" },
  { id: "j6", sessionID: "parent", kind: "subagent", status: "paused", childSessionID: "child-6" },
]

describe("toActivities", () => {
  const directories: Record<string, string | undefined> = {
    "child-1": "C:/proj/wt-a",
    "child-2": "C:/proj/wt-a",
    "child-3": "C:/proj/wt-b",
  }
  const sessionDirectory = (sessionID: string) => directories[sessionID]

  test("converts subagent jobs and keeps their status", () => {
    expect(toActivities(jobs, sessionDirectory).map((activity) => [activity.jobID, activity.status])).toEqual([
      ["j1", "running"],
      ["j2", "completed"],
      ["j3", "error"],
    ])
  })

  test("carries the parent and child sessions, agent, description and directory", () => {
    expect(toActivities(jobs, sessionDirectory)[0]).toEqual({
      jobID: "j1",
      parentSessionID: "parent",
      sessionID: "child-1",
      agent: "explore",
      description: "Search",
      status: "running",
      directory: "C:/proj/wt-a",
      started: 1_000,
      completed: 2_000,
    })
  })

  test("carries the job's start and completion times, and leaves them undefined without one", () => {
    const [first, second] = toActivities(jobs, sessionDirectory)
    expect([first.started, first.completed]).toEqual([1_000, 2_000])
    expect(second.started).toBeUndefined()
    expect(second.completed).toBeUndefined()
  })

  test("skips other kinds, jobs without a child session and unknown statuses", () => {
    expect(toActivities(jobs, sessionDirectory).map((activity) => activity.jobID)).toEqual(["j1", "j2", "j3"])
  })

  test("leaves the directory undefined when the session is unknown", () => {
    expect(toActivities([jobs[0]], () => undefined)[0].directory).toBeUndefined()
  })

  test("is empty without jobs", () => {
    expect(toActivities([], sessionDirectory)).toEqual([])
  })
})
