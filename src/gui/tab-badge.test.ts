/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { tabBadgeCount } from "./tab-badge"

describe("tabBadgeCount", () => {
  test("draws the matched entry's total", () => {
    expect(tabBadgeCount({ total: 3 }, true)).toBe(3)
    expect(tabBadgeCount({ total: 99 }, true)).toBe(99)
  })

  test("keeps a zero total as zero", () => {
    expect(tabBadgeCount({ total: 0 }, true)).toBe(0)
  })

  test("counts zero for a known tab without an entry (a draft)", () => {
    expect(tabBadgeCount(undefined, true)).toBe(0)
  })

  test("has no count for an unresolved tab", () => {
    expect(tabBadgeCount(undefined, false)).toBeUndefined()
    expect(tabBadgeCount({ total: 3 }, false)).toBeUndefined()
  })
})
