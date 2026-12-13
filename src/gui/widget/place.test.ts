/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { clampPosition, clampSize } from "./place"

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
