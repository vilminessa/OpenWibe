/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { ShellJobLike } from "./shells"
import { aggregateShells } from "./shells"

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

describe("aggregateShells", () => {
  test("keeps only running shell jobs, deduped by job id", () => {
    expect(aggregateShells(jobsByRoot, sessionDirectory).map((shell) => shell.jobID)).toEqual(["s3", "s1"])
  })

  test("carries the command, start time and the directory of the session that started it", () => {
    expect(aggregateShells(jobsByRoot, sessionDirectory)).toEqual([
      { jobID: "s3", sessionID: "child-b", command: "sleep 1", started: 10, directory: "C:/b" },
      { jobID: "s1", sessionID: "child-a", command: "bun test", started: 20, directory: "C:/a" },
    ])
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
