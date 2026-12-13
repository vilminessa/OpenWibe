/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { clampLimit, clampSkip, failureMessage, logArgs, parseLog, parseRefs } from "./log"

/** One git record, in the format `PRETTY` asks for. */
function record(
  hash: string,
  parents: string,
  author: string,
  time: string,
  refs: string,
  subject: string,
): string {
  return [hash, parents, author, time, refs, subject].join("\x00") + "\x1e"
}

describe("logArgs", () => {
  test("passes the directory as one argument, never through a shell", () => {
    const directory = "C:\\a b; rm -rf ~"
    const args = logArgs({ directory, all: false, limit: 2, skip: 3 })
    expect(args.slice(0, 2)).toEqual(["-C", directory])
    expect(args.slice(2, 5)).toEqual(["log", "HEAD", "--date-order"])
    expect(args.slice(5, 9)).toEqual(["-n", "3", "--skip", "3"])
    expect(args).toContain("--decorate=full")
    expect(args[args.length - 1]).toContain("--pretty=format:")
  })

  test("reads every branch when asked", () => {
    expect(logArgs({ directory: "C:/repo", all: true, limit: 100, skip: 0 })).toContain("--all")
  })
})

describe("clampLimit and clampSkip", () => {
  test("keep the page size positive, whole and bounded", () => {
    expect(clampLimit(0)).toBe(1)
    expect(clampLimit(-5)).toBe(1)
    expect(clampLimit(2.9)).toBe(2)
    expect(clampLimit(10_000)).toBe(1000)
    expect(clampLimit(Number.NaN)).toBe(100)
  })

  test("keep the offset non-negative and whole", () => {
    expect(clampSkip(-2)).toBe(0)
    expect(clampSkip(2.7)).toBe(2)
    expect(clampSkip(Number.NaN)).toBe(0)
  })
})

describe("parseRefs", () => {
  test("classifies branches, remotes, tags and HEAD by their full ref names", () => {
    expect(
      parseRefs("HEAD -> refs/heads/main, tag: refs/tags/v1.0, refs/remotes/origin/main, refs/heads/feature/x"),
    ).toEqual([
      { name: "main", kind: "head" },
      { name: "v1.0", kind: "tag" },
      { name: "origin/main", kind: "remote" },
      // A slashed branch is a branch, not a remote.
      { name: "feature/x", kind: "branch" },
    ])
  })

  test("reads a detached HEAD and a lightweight tag", () => {
    expect(parseRefs("HEAD, refs/tags/v2")).toEqual([
      { name: "HEAD", kind: "head" },
      { name: "v2", kind: "tag" },
    ])
  })

  test("keeps a ref outside the known namespaces as other", () => {
    expect(parseRefs("refs/stash")).toEqual([{ name: "stash", kind: "other" }])
  })

  test("is empty without decorations", () => {
    expect(parseRefs("")).toEqual([])
  })
})

describe("parseLog", () => {
  const stdout =
    record("h1", "p1 p2", "Ann", "1700000000", "HEAD -> refs/heads/main, tag: refs/tags/v1", "Merge the work") +
    "\n" +
    record("h2", "p1", "Bob", "1699990000", "", "Plain subject")

  test("parses every field", () => {
    const page = parseLog(stdout, 100)
    expect(page.hasMore).toBe(false)
    expect(page.commits).toEqual([
      {
        hash: "h1",
        parents: ["p1", "p2"],
        author: "Ann",
        time: 1700000000,
        refs: [
          { name: "main", kind: "head" },
          { name: "v1", kind: "tag" },
        ],
        subject: "Merge the work",
      },
      {
        hash: "h2",
        parents: ["p1"],
        author: "Bob",
        time: 1699990000,
        refs: [],
        subject: "Plain subject",
      },
    ])
  })

  test("reports more when git returned more than the page size", () => {
    const page = parseLog(stdout, 1)
    expect(page.commits).toHaveLength(1)
    expect(page.hasMore).toBe(true)
  })

  test("handles a root commit and an empty output", () => {
    expect(parseLog(record("root", "", "Ann", "1", "", "First"), 10).commits[0].parents).toEqual([])
    expect(parseLog("", 10)).toEqual({ commits: [], hasMore: false })
  })
})

describe("failureMessage", () => {
  test("prefers git's first stderr line", () => {
    expect(failureMessage(new Error("Command failed"), "fatal: not a git repository\n")).toBe(
      "fatal: not a git repository",
    )
  })

  test("falls back to the error's message", () => {
    expect(failureMessage(new Error("spawn git ENOENT"), "")).toBe("spawn git ENOENT")
  })
})
