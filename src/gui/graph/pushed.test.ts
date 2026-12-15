/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { spawn } from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import type { GraphCommit, GraphPage } from "./contract"
import { remoteStatus } from "./main"
import type { PushStatus } from "./pushed"
import { createPushMatcher, parseUpstreamTrack, remoteArgs, remoteIsPattern, withPushStatus } from "./pushed"

const H1 = "a".repeat(40)
const H2 = "b".repeat(40)
const H3 = "c".repeat(40)

/** One commit of a test page. */
function commit(hash: string): GraphCommit {
  return { hash, parents: [], author: "Ann", time: 1, refs: [], subject: "Subject" }
}

/** A page over the given hashes, with an error set so tests can check it survives. */
function page(...hashes: string[]): GraphPage {
  return { commits: hashes.map(commit), hasMore: false, error: "boom" }
}

describe("remoteArgs", () => {
  test("lists every remote's refs by default", () => {
    expect(remoteArgs("C:/repo")).toEqual(["-C", "C:/repo", "rev-list", "--remotes"])
  })

  test("narrows the listing to one remote", () => {
    expect(remoteArgs("C:/repo", "origin")).toEqual(["-C", "C:/repo", "rev-list", "--remotes=origin"])
  })

  test("treats an empty remote as all of them", () => {
    expect(remoteArgs("C:/repo", "")).toContain("--remotes")
  })
})

describe("remoteIsPattern", () => {
  test("keeps ordinary remote names on --remotes", () => {
    expect(remoteIsPattern("origin")).toBe(false)
    expect(remoteIsPattern("my/remote")).toBe(false)
    expect(remoteIsPattern("a-b_c.d")).toBe(false)
  })

  test("flags the names fnmatch would read as a glob", () => {
    expect(remoteIsPattern("a*b")).toBe(true)
    expect(remoteIsPattern("a?b")).toBe(true)
    expect(remoteIsPattern("a[b")).toBe(true)
    expect(remoteIsPattern("a\\b")).toBe(true)
  })
})

describe("createPushMatcher", () => {
  test("finds wanted hashes and ignores the rest", () => {
    const matcher = createPushMatcher([H1, H2])
    matcher.write(`${H1}\n${H3}\n`)
    expect(matcher.done).toBe(false)
    const status = matcher.end()
    expect(status.found).toEqual(new Set([H1]))
    expect(status.hasRemotes).toBe(true)
  })

  test("joins a hash split across chunk boundaries", () => {
    const matcher = createPushMatcher([H1])
    matcher.write(H1.slice(0, 7))
    matcher.write(H1.slice(7, 39))
    matcher.write(H1.slice(39) + "\n")
    expect(matcher.done).toBe(true)
  })

  test("reads CRLF line ends, even when the pair is split", () => {
    const first = createPushMatcher([H1])
    first.write(`${H1}\r\n`)
    expect(first.end().found).toEqual(new Set([H1]))

    const second = createPushMatcher([H2])
    second.write(`${H2}\r`)
    second.write("\n")
    expect(second.end().found).toEqual(new Set([H2]))
  })

  test("is done once every hash is found, and stays done", () => {
    const matcher = createPushMatcher([H1, H2])
    matcher.write(`${H1}\n`)
    expect(matcher.done).toBe(false)
    matcher.write(`${H2}\n`)
    expect(matcher.done).toBe(true)
    // Late output after the caller stopped git changes nothing.
    matcher.write(`${H3}\n`)
    expect(matcher.end().found).toEqual(new Set([H1, H2]))
  })

  test("reports no remotes when git listed nothing", () => {
    const matcher = createPushMatcher([H1])
    expect(matcher.end()).toEqual({ complete: true, hasRemotes: false, found: new Set() })
  })

  test("keeps an unfinished listing incomplete and unknown hashes absent", () => {
    const matcher = createPushMatcher([H1, H2])
    matcher.write(`${H1}\n`)
    const status = matcher.end(false)
    expect(status.complete).toBe(false)
    expect(status.hasRemotes).toBe(true)
    expect(status.found).toEqual(new Set([H1]))
  })

  test("counts a last line without its newline only when the listing finished", () => {
    const finished = createPushMatcher([H1])
    finished.write(H1)
    expect(finished.end(true).found).toEqual(new Set([H1]))

    const cut = createPushMatcher([H1])
    cut.write(H1.slice(0, 20))
    expect(cut.end(false).found).toEqual(new Set())
  })

  test("finalizes once, however often end is called", () => {
    const matcher = createPushMatcher([H1])
    matcher.write(`${H1}\n`)
    const first = matcher.end()
    expect(matcher.end(false)).toBe(first)
  })
})

describe("withPushStatus", () => {
  test("marks found commits pushed and the rest local once the listing completed", () => {
    const result = withPushStatus(page(H1, H2), { complete: true, hasRemotes: true, found: new Set([H1]) })
    expect(result.commits.map((entry) => entry.pushed)).toEqual([true, false])
  })

  test("leaves unfound commits unmarked when the listing did not finish", () => {
    const result = withPushStatus(page(H1, H2), { complete: false, hasRemotes: true, found: new Set([H1]) })
    expect(result.commits.map((entry) => entry.pushed)).toEqual([true, undefined])
    // The key is absent, not present with undefined.
    expect("pushed" in result.commits[1]).toBe(false)
  })

  test("marks nothing without remote refs", () => {
    const result = withPushStatus(page(H1), { complete: true, hasRemotes: false, found: new Set() })
    expect(result.commits[0].pushed).toBeUndefined()
    expect("pushed" in result.commits[0]).toBe(false)
  })

  test("keeps the error and every other field", () => {
    const before = page(H1)
    const after = withPushStatus(before, { complete: true, hasRemotes: true, found: new Set() })
    expect(after.error).toBe("boom")
    expect(after.hasMore).toBe(false)
    expect(after.commits[0]).toEqual({ ...before.commits[0], pushed: false })
  })

  test("returns the page untouched when there is nothing to say", () => {
    const before = page(H1)
    expect(withPushStatus(before, { complete: false, hasRemotes: false, found: new Set() })).toBe(before)
  })
})

describe("parseUpstreamTrack", () => {
  test("reads ahead and behind together", () => {
    expect(parseUpstreamTrack("[ahead 2, behind 1]")).toEqual({ ahead: 2, behind: 1 })
    expect(parseUpstreamTrack(" [ahead 1, behind 2] ")).toEqual({ ahead: 1, behind: 2 })
  })

  test("reads a single count, with or without brackets", () => {
    expect(parseUpstreamTrack("[ahead 2]")).toEqual({ ahead: 2 })
    expect(parseUpstreamTrack("ahead 2")).toEqual({ ahead: 2 })
    expect(parseUpstreamTrack("[behind 3]")).toEqual({ behind: 3 })
    expect(parseUpstreamTrack("behind 10")).toEqual({ behind: 10 })
  })

  test("reads a gone upstream", () => {
    expect(parseUpstreamTrack("[gone]")).toEqual({ gone: true })
  })

  test("is empty when the branch and its upstream are level", () => {
    expect(parseUpstreamTrack("")).toEqual({})
    expect(parseUpstreamTrack("  ")).toEqual({})
  })

  test("ignores text it does not know", () => {
    expect(parseUpstreamTrack("[weird 4]")).toEqual({})
    expect(parseUpstreamTrack("[ahead]")).toEqual({})
  })
})

/** A child process stand-in: stdout is fed by the test and lifecycle events are emitted on demand. */
class FakeChild extends EventEmitter {
  readonly stdout = new PassThrough()
  killed = false
  kill(): boolean {
    this.killed = true
    return true
  }
}

/** Lets the stream deliver what was written before a test emits the next event. */
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe("remoteStatus", () => {
  const revisions = ["-C", "C:/repo", "rev-list", "--remotes"]

  /** Starts a listing over a fake child, with a short timeout so a hung listing fails the test fast. */
  function start(hashes: string[], signal?: AbortSignal, timeout = 50): { child: FakeChild; status: Promise<PushStatus> } {
    const child = new FakeChild()
    const spawnGit = (() => child) as unknown as typeof spawn
    const status = remoteStatus(revisions, hashes, signal ?? new AbortController().signal, spawnGit, timeout)
    return { child, status }
  }

  test("completes when git closes cleanly", async () => {
    const { child, status } = start([H1, H2])
    child.stdout.write(`${H1}\n`)
    await tick()
    child.emit("close", 0)
    expect(await status).toEqual({ complete: true, hasRemotes: true, found: new Set([H1]) })
  })

  test("stops git as soon as the page is found", async () => {
    const { child, status } = start([H1])
    child.stdout.write(`${H1}\n`)
    await tick()
    expect(child.killed).toBe(true)
    expect(await status).toEqual({ complete: true, hasRemotes: true, found: new Set([H1]) })
  })

  test("reports no remote refs on an empty listing", async () => {
    const { child, status } = start([H1])
    child.emit("close", 0)
    expect(await status).toEqual({ complete: true, hasRemotes: false, found: new Set() })
  })

  test("treats a failed exit as an unfinished listing", async () => {
    const { child, status } = start([H1])
    child.emit("close", 128)
    expect((await status).complete).toBe(false)
  })

  test("stops on abort and leaves the listing incomplete", async () => {
    const controller = new AbortController()
    const { child, status } = start([H1, H2], controller.signal)
    child.stdout.write(`${H1}\n`)
    await tick()
    controller.abort()
    expect(child.killed).toBe(true)
    const result = await status
    expect(result.complete).toBe(false)
    expect(result.found).toEqual(new Set([H1]))
  })

  test("stops on timeout instead of waiting forever", async () => {
    const { child, status } = start([H1], undefined, 5)
    const result = await status
    expect(child.killed).toBe(true)
    expect(result.complete).toBe(false)
  })

  test("resolves when git cannot start", async () => {
    const { child, status } = start([H1])
    child.emit("error", new Error("spawn git ENOENT"))
    expect((await status).complete).toBe(false)
  })

  test("ignores a late close after it settled", async () => {
    const { child, status } = start([H1])
    child.stdout.write(`${H1}\n`)
    await tick()
    const first = await status
    child.emit("close", 0)
    expect(await status).toBe(first)
  })
})
