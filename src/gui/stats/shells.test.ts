/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { ShellActivity, ShellJobLike } from "./shells"
import { aggregateShells, shellsByProject } from "./shells"

const directories: Record<string, string | undefined> = { "child-a": "C:/a", "child-b": "C:/b" }
const sessionDirectory = (sessionID: string) => directories[sessionID]

const jobsByRoot = new Map<string, readonly ShellJobLike[]>([
  [
    "root-a",
    [
      { id: "s1", kind: "shell", status: "running", sessionID: "child-a", command: "bun test", time: { started: 20 } },
      { id: "s2", kind: "shell", status: "completed", sessionID: "child-a", command: "ls" },
      { id: "a1", kind: "subagent", status: "running", sessionID: "child-a" },
    ],
  ],
  [
    "root-b",
    [
      { id: "s1", kind: "shell", status: "running", sessionID: "child-a", command: "bun test", time: { started: 20 } },
      { id: "s3", kind: "shell", status: "running", sessionID: "child-b", command: "sleep 1", time: { started: 10 } },
    ],
  ],
])

const projects: Record<string, string | undefined> = { "root-a": "project-a", "root-b": "project-b" }
const projectOfRoot = (rootID: string) => projects[rootID]

describe("aggregateShells", () => {
  test("keeps only running shell jobs, deduped by job id", () => {
    expect(aggregateShells(jobsByRoot, sessionDirectory).map((shell) => shell.jobID)).toEqual(["s3", "s1"])
  })

  test("carries the command, start time and the directory of the session that started it", () => {
    expect(aggregateShells(jobsByRoot, sessionDirectory)).toEqual([
      { jobID: "s3", sessionID: "child-b", command: "sleep 1", started: 10, directory: "C:/b", projectID: undefined },
      { jobID: "s1", sessionID: "child-a", command: "bun test", started: 20, directory: "C:/a", projectID: undefined },
    ])
  })

  test("takes each shell's project from the root that listed it", () => {
    expect(aggregateShells(jobsByRoot, sessionDirectory, projectOfRoot)).toEqual([
      { jobID: "s3", sessionID: "child-b", command: "sleep 1", started: 10, directory: "C:/b", projectID: "project-b" },
      { jobID: "s1", sessionID: "child-a", command: "bun test", started: 20, directory: "C:/a", projectID: "project-a" },
    ])
  })

  test("keeps the first listing of a duplicated job, with its project", () => {
    const shells = aggregateShells(jobsByRoot, sessionDirectory, projectOfRoot)
    expect(shells.find((shell) => shell.jobID === "s1")?.projectID).toBe("project-a")
  })

  test("leaves the project undefined when the root's project is unknown", () => {
    const jobs = new Map([["root", [{ id: "s1", kind: "shell", status: "running", sessionID: "child-a" }]]])
    expect(aggregateShells(jobs, sessionDirectory, () => undefined)[0].projectID).toBeUndefined()
  })

  test("leaves the directory undefined for an unknown session", () => {
    const jobs = new Map([["root", [{ id: "s1", kind: "shell", status: "running", sessionID: "gone" }]]])
    expect(aggregateShells(jobs, () => undefined)[0].directory).toBeUndefined()
  })

  test("orders jobs without a start time last", () => {
    const jobs = new Map([
      [
        "root",
        [
          { id: "b", kind: "shell", status: "running", sessionID: "child-a" },
          { id: "a", kind: "shell", status: "running", sessionID: "child-a", time: { started: 5 } },
        ],
      ],
    ])
    expect(aggregateShells(jobs, sessionDirectory).map((shell) => shell.jobID)).toEqual(["a", "b"])
  })

  test("is empty without jobs", () => {
    expect(aggregateShells(new Map(), sessionDirectory)).toEqual([])
  })
})

const shell = (jobID: string, projectID?: string): ShellActivity => ({
  jobID,
  sessionID: "child-a",
  projectID,
})

describe("shellsByProject", () => {
  test("groups shells by project, keeping their order", () => {
    const grouped = shellsByProject([shell("s1", "a"), shell("s2", "b"), shell("s3", "a")])
    expect([...grouped.keys()]).toEqual(["a", "b"])
    expect(grouped.get("a")?.map((entry) => entry.jobID)).toEqual(["s1", "s3"])
    expect(grouped.get("b")?.map((entry) => entry.jobID)).toEqual(["s2"])
  })

  test("files shells without a project under the empty key instead of dropping them", () => {
    const grouped = shellsByProject([shell("s1"), shell("s2", "a")])
    expect(grouped.get("")?.map((entry) => entry.jobID)).toEqual(["s1"])
    expect(grouped.get("a")?.map((entry) => entry.jobID)).toEqual(["s2"])
  })

  test("is empty without shells", () => {
    expect(shellsByProject([]).size).toBe(0)
  })
})
