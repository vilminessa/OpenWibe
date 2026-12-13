/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { TabCandidate } from "./tab-match"
import { matchTab, normalizeTabText } from "./tab-match"

const candidates: readonly TabCandidate[] = [
  { id: "s1", title: "Fix login bug" },
  { id: "s2", title: "Refactor parser" },
  { id: "s3", title: "Duplicate" },
  { id: "s4", title: "Duplicate" },
  { id: "s5", title: "" },
  { id: "s6" },
]

describe("normalizeTabText", () => {
  test("trims and collapses whitespace", () => {
    expect(normalizeTabText("  Fix \n login\tbug  ")).toBe("Fix login bug")
  })

  test("is empty for whitespace only", () => {
    expect(normalizeTabText(" \n\t ")).toBe("")
  })
})

describe("matchTab", () => {
  test("matches an exact title", () => {
    expect(matchTab("Refactor parser", candidates)).toBe("s2")
  })

  test("trims the tab text and the session title", () => {
    expect(matchTab("  Fix login bug  ", candidates)).toBe("s1")
    expect(matchTab("Fix login bug", [{ id: "s1", title: "  Fix login bug  " }])).toBe("s1")
  })

  test("collapses inner whitespace on both sides", () => {
    expect(matchTab("Fix   login\nbug", candidates)).toBe("s1")
  })

  test("is case-sensitive", () => {
    expect(matchTab("fix login bug", candidates)).toBeUndefined()
  })

  test("returns undefined for a title shared by two sessions", () => {
    expect(matchTab("Duplicate", candidates)).toBeUndefined()
  })

  test("keeps a session listed twice unambiguous", () => {
    expect(
      matchTab("Duplicate", [
        { id: "s3", title: "Duplicate" },
        { id: "s3", title: "Duplicate" },
      ]),
    ).toBe("s3")
  })

  test("ignores empty and missing titles", () => {
    expect(matchTab("", candidates)).toBeUndefined()
    expect(matchTab("   ", candidates)).toBeUndefined()
  })

  test("returns undefined when nothing matches", () => {
    expect(matchTab("Unknown", candidates)).toBeUndefined()
    expect(matchTab("Anything", [])).toBeUndefined()
  })
})
