/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import {
  centeredY,
  clampPosition,
  clampSize,
  magnetX,
  snappedX,
  snapThreshold,
  THROW_VELOCITY,
  throwSide,
  velocityX,
} from "./place"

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

describe("centeredY", () => {
  const viewportHeight = 800
  const margin = 12

  test("centers a short card", () => {
    expect(centeredY(200, viewportHeight, margin)).toBe(300)
  })

  test("centers a tall card", () => {
    expect(centeredY(600, viewportHeight, margin)).toBe(100)
  })

  test("stops at the margin when the card is taller than the window", () => {
    expect(centeredY(900, viewportHeight, margin)).toBe(margin)
  })

  test("keeps the margin when the centered place would cross it", () => {
    expect(centeredY(790, viewportHeight, margin)).toBe(margin)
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

describe("snapThreshold", () => {
  test("keeps a usable minimum in a narrow window", () => {
    expect(snapThreshold(320)).toBe(56)
    expect(snapThreshold(460)).toBe(56)
  })

  test("scales with a normal window", () => {
    expect(snapThreshold(800)).toBe(96)
    expect(snapThreshold(1000)).toBe(120)
    expect(snapThreshold(1280)).toBe(154)
  })

  test("stops growing in a very wide window", () => {
    expect(snapThreshold(1920)).toBe(180)
    expect(snapThreshold(3840)).toBe(180)
  })

  test("does not capture a card centered in a normal window", () => {
    const viewport = 1280
    const width = 380
    const center = (viewport - width) / 2
    expect(magnetX(center, width, viewport, 12, snapThreshold(viewport)).snap).toBeUndefined()
  })
})

describe("velocityX", () => {
  test("measures a steady throw", () => {
    expect(
      velocityX([
        { x: 100, time: 0 },
        { x: 140, time: 16 },
        { x: 180, time: 32 },
      ]),
    ).toBeCloseTo(2.5)
  })

  test("is zero without two samples", () => {
    expect(velocityX([])).toBe(0)
    expect(velocityX([{ x: 100, time: 0 }])).toBe(0)
  })

  test("is zero when time does not advance", () => {
    expect(
      velocityX([
        { x: 100, time: 5 },
        { x: 180, time: 5 },
      ]),
    ).toBe(0)
  })

  test("smooths a jittery tail over the window", () => {
    // Net 90px over 60ms even though the last step reverses.
    expect(
      velocityX([
        { x: 0, time: 0 },
        { x: 100, time: 50 },
        { x: 90, time: 60 },
      ]),
    ).toBeCloseTo(1.5)
  })
})

describe("throwSide", () => {
  test("a fast throw right picks the right edge", () => {
    expect(throwSide(0.8)).toBe("right")
  })

  test("a fast throw left picks the left edge", () => {
    expect(throwSide(-0.8)).toBe("left")
  })

  test("exactly at the throw speed counts as a throw", () => {
    expect(throwSide(THROW_VELOCITY)).toBe("right")
    expect(throwSide(-THROW_VELOCITY)).toBe("left")
  })

  test("a slow release picks no edge", () => {
    expect(throwSide(0)).toBeUndefined()
    expect(throwSide(0.1)).toBeUndefined()
    expect(throwSide(-0.1)).toBeUndefined()
  })

  test("a custom threshold moves the cut", () => {
    expect(throwSide(0.1, 0.05)).toBe("right")
    expect(throwSide(-0.1, 0.05)).toBe("left")
    expect(throwSide(0.4, 0.5)).toBeUndefined()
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
