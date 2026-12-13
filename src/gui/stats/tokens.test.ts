/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { TokenLike } from "./tokens"
import { addTokens, EMPTY_TOKENS, totalTokens } from "./tokens"

const tokens = (input: number, output: number, reasoning: number, read: number, write: number): TokenLike => ({
  input,
  output,
  reasoning,
  cache: { read, write },
})

describe("tokens", () => {
  test("empty usage is zero", () => {
    expect(totalTokens(EMPTY_TOKENS)).toBe(0)
  })

  test("totals input, output, reasoning and both cache directions", () => {
    expect(totalTokens(tokens(1, 2, 3, 4, 5))).toBe(15)
  })

  test("adds usages field by field, including the cache", () => {
    expect(addTokens(tokens(1, 2, 3, 4, 5), tokens(10, 20, 30, 40, 50))).toEqual(tokens(11, 22, 33, 44, 55))
  })

  test("does not mutate its inputs", () => {
    const left = tokens(1, 0, 0, 0, 0)
    const right = tokens(2, 0, 0, 0, 0)
    addTokens(left, right)
    expect([left.input, right.input]).toEqual([1, 2])
  })
})
