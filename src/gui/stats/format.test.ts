/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { DurationLabels } from "./format"
import { formatDuration, formatTokens, formatUSD } from "./format"

const labels: DurationLabels = { d: "d", h: "h", m: "m", s: "s", separator: "" }

describe("formatTokens", () => {
  test("keeps counts below a thousand whole", () => {
    expect(formatTokens(0, "en")).toBe("0")
    expect(formatTokens(999, "en")).toBe("999")
  })

  test("shortens thousands, millions and billions", () => {
    expect(formatTokens(1_000, "en")).toBe("1k")
    expect(formatTokens(12_345, "en")).toBe("12.3k")
    expect(formatTokens(1_200_000, "en")).toBe("1.2M")
    expect(formatTokens(3_400_000_000, "en")).toBe("3.4B")
  })

  test("promotes a value that would round up to 1000 of its unit", () => {
    expect(formatTokens(999_950, "en")).toBe("1M")
    expect(formatTokens(999_949, "en")).toBe("999.9k")
    expect(formatTokens(999_950_000, "en")).toBe("1B")
  })

  test("keeps the sign", () => {
    expect(formatTokens(-12_345, "en")).toBe("-12.3k")
  })
})

describe("formatUSD", () => {
  test("shows cents with the currency symbol", () => {
    expect(formatUSD(0.42, "en")).toBe("$0.42")
    expect(formatUSD(1.5, "en")).toBe("$1.50")
    expect(formatUSD(0, "en")).toBe("$0.00")
  })

  test("reads a positive sub-cent amount as less than a cent", () => {
    expect(formatUSD(0.005, "en")).toBe("<$0.01")
  })
})

describe("formatDuration", () => {
  test("shows at most two units, largest first", () => {
    expect(formatDuration(12_000, labels)).toBe("12s")
    expect(formatDuration(4 * 60_000 + 12_000, labels)).toBe("4m 12s")
    expect(formatDuration(3_600_000 + 23 * 60_000, labels)).toBe("1h 23m")
    expect(formatDuration(2 * 86_400_000 + 4 * 3_600_000, labels)).toBe("2d 4h")
  })

  test("reads negative and sub-second durations as zero", () => {
    expect(formatDuration(-5_000, labels)).toBe("0s")
    expect(formatDuration(-1, labels)).toBe("0s")
    expect(formatDuration(500, labels)).toBe("0s")
  })

  test("puts the locale's separator between a number and its unit", () => {
    expect(formatDuration(12_000, { ...labels, s: "с", separator: " " })).toBe("12 с")
  })
})
