/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { shown } from "./zero-setting"

describe("shown", () => {
  test("a zero is hidden while zeros are hidden", () => {
    expect(shown(0, true)).toBe(false)
  })

  test("a zero shows when zeros are shown", () => {
    expect(shown(0, false)).toBe(true)
  })

  test("a positive value always shows", () => {
    expect(shown(5, true)).toBe(true)
    expect(shown(5, false)).toBe(true)
  })
})
