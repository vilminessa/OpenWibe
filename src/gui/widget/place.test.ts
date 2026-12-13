/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { clampPosition } from "./place"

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
