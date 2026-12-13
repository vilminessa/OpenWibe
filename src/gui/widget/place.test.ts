/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { clampPosition, clampSize, magnetX, snappedX } from "./place"

describe("clampPosition", () => {
  const size = { width: 380, height: 200 }
  const viewport = { width: 1000, height: 800 }

  test("keeps a position that already fits", () => {
    expect(clampPosition({ x: 10, y: 20 }, size, viewport, 8)).toEqual({ x: 10, y: 20 })
  })

  test("pulls a widget back from the right and bottom edges", () => {
    expect(clampPosition({ x: 900, y: 700 }, size, viewport, 8)).toEqual({ x: 612, y: 592 })
  })

  test("stops at the margin when the viewport is smaller than the widget", () => {
    expect(clampPosition({ x: 50, y: 50 }, size, { width: 300, height: 150 }, 8)).toEqual({ x: 8, y: 8 })
  })

  test("allows negative positions only up to the margin", () => {
    expect(clampPosition({ x: -40, y: -5 }, size, viewport, 8)).toEqual({ x: 8, y: 8 })
  })
})

describe("snappedX", () => {
  test("sticks a card to the left margin", () => {
    expect(snappedX("left", 380, 1000, 12)).toBe(12)
  })

  test("mirrors the place for the right edge", () => {
    expect(snappedX("right", 380, 1000, 12)).toBe(608)
  })

  test("keeps a card wider than the window at the left margin", () => {
    expect(snappedX("right", 1200, 1000, 12)).toBe(12)
  })
})

describe("magnetX", () => {
  const width = 380
  const viewport = 1000
  const margin = 12
  const threshold = 36

  test("leaves a card far from both edges alone", () => {
    expect(magnetX(300, width, viewport, margin, threshold)).toEqual({ x: 300, snap: undefined })
  })

  test("pulls a card near the left edge toward it", () => {
    const result = magnetX(30, width, viewport, margin, threshold)
    expect(result.snap).toBe("left")
    expect(result.x).toBeCloseTo(21)
  })

  test("pulls a card near the right edge toward it", () => {
    const result = magnetX(590, width, viewport, margin, threshold)
    expect(result.snap).toBe("right")
    expect(result.x).toBeCloseTo(599)
  })

  test("does nothing exactly at the threshold", () => {
    expect(magnetX(48, width, viewport, margin, threshold)).toEqual({ x: 48, snap: undefined })
    expect(magnetX(572, width, viewport, margin, threshold)).toEqual({ x: 572, snap: undefined })
  })

  test("handles a card wider than the window", () => {
    // Both edges meet at the margin: the card can only be pulled to it.
    const near = magnetX(30, 1200, viewport, margin, threshold)
    expect(near.snap).toBe("left")
    expect(near.x).toBeCloseTo(21)
    expect(magnetX(300, 1200, viewport, margin, threshold)).toEqual({ x: 300, snap: undefined })
  })

  test("prefers the nearer edge when both are in reach", () => {
    // viewport 460: left margin 12, right place 68; x 40 is 28 from both.
    const tie = magnetX(40, 380, 460, margin, threshold)
    expect(tie.snap).toBe("left")
    expect(tie.x).toBeCloseTo(12 + (28 * 28) / threshold)
    const right = magnetX(44, 380, 460, margin, threshold)
    expect(right.snap).toBe("right")
    expect(right.x).toBeCloseTo(52)
  })
})

describe("clampSize", () => {
  const bounds = { min: { width: 280, height: 180 }, max: { width: 700, height: 500 } }

  test("keeps a size that already fits", () => {
    expect(clampSize({ width: 400, height: 300 }, bounds)).toEqual({ width: 400, height: 300 })
  })

  test("grows a size below the minimum to it", () => {
    expect(clampSize({ width: 120, height: 40 }, bounds)).toEqual({ width: 280, height: 180 })
  })

  test("stops a size at the room left in the viewport", () => {
    expect(clampSize({ width: 1200, height: 900 }, bounds)).toEqual({ width: 700, height: 500 })
  })

  test("keeps the minimum when the viewport leaves less room than it", () => {
    expect(clampSize({ width: 400, height: 300 }, { min: bounds.min, max: { width: 200, height: 100 } })).toEqual(
      bounds.min,
    )
  })
})
