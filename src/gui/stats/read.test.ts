/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { StatsData } from "./read"
import { readShellStats, readTokenStats } from "./read"
import type { StatsSession } from "./session-totals"
import type { ShellJobLike } from "./shells"
import { totalTokens } from "./tokens"

const usage = (input: number) => ({
  input,
  output: 0,
  reasoning: 0,
  cache: { read: 0, write: 0 },
})

const sessions: StatsSession[] = [
  { id: "root", projectID: "p", location: { directory: "C:/p" }, tokens: usage(10), cost: 1 },
  { id: "child", parentID: "root", location: { directory: "C:/p/wt" }, tokens: usage(5), cost: 0.5 },
  { id: "other", projectID: "q", location: { directory: "C:/q" }, tokens: usage(1), cost: 0.1 },
]

const jobs: Record<string, readonly ShellJobLike[]> = {
  root: [
    { id: "s1", kind: "shell", status: "running", sessionID: "child", command: "bun test", time: { started: 5 } },
  ],
  other: [{ id: "s2", kind: "shell", status: "running", sessionID: "other", command: "ls", time: { started: 9 } }],
}

function data(overrides: Partial<StatsData> = {}): StatsData {
  return {
    session: {
      list: () => sessions,
      get: (id) => sessions.find((session) => session.id === id),
    },
    job: { list: (id) => jobs[id] ?? [] },
    ...overrides,
  }
}

describe("readTokenStats", () => {
  test("sums every root's subtree once", () => {
    const stats = readTokenStats(data())
    expect(totalTokens(stats.tokens)).toBe(16)
    expect(stats.cost).toBeCloseTo(1.6)
    expect(stats.sessions).toBe(3)
  })

  test("yields zeros when the server reports no usage", () => {
    const stats = readTokenStats(data({ session: { list: () => [{ id: "bare" }] } }))
    expect(totalTokens(stats.tokens)).toBe(0)
    expect(stats.cost).toBe(0)
    expect(stats.sessions).toBe(1)
  })

  test("is empty without sessions", () => {
    expect(readTokenStats(data({ session: { list: () => [] } }))).toEqual({
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      cost: 0,
      sessions: 0,
    })
  })
})

describe("readShellStats", () => {
  test("collects running shells from every root, with their session's directory and their root's project", () => {
    expect(readShellStats(data())).toEqual([
      { jobID: "s1", sessionID: "child", command: "bun test", started: 5, directory: "C:/p/wt", projectID: "p" },
      { jobID: "s2", sessionID: "other", command: "ls", started: 9, directory: "C:/q", projectID: "q" },
    ])
  })

  test("leaves the project undefined when the root has none", () => {
    const bare: StatsSession[] = [{ id: "root", location: { directory: "C:/p" } }]
    const shellJobs: Record<string, readonly ShellJobLike[]> = {
      root: [{ id: "s1", kind: "shell", status: "running", sessionID: "root" }],
    }
    const stats = readShellStats({ session: { list: () => bare }, job: { list: (id) => shellJobs[id] ?? [] } })
    expect(stats[0].projectID).toBeUndefined()
  })

  test("has none without the jobs API", () => {
    expect(readShellStats({ session: { list: () => sessions } })).toEqual([])
  })

  test("leaves the directory undefined when the session is not loaded", () => {
    expect(readShellStats(data({ session: { list: () => sessions } }))[0].directory).toBeUndefined()
  })
})
