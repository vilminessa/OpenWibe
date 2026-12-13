/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { mockSolidClient } from "../test-solid"

const solid = await mockSolidClient()
const { createClock, tickPeriod } = await import("./clock")

describe("tickPeriod", () => {
  test("ticks once a second while something runs on screen", () => {
    expect(tickPeriod(true, 1)).toBe(1000)
  })

  test("stops when nothing runs or the view is hidden", () => {
    expect(tickPeriod(true, 0)).toBeUndefined()
    expect(tickPeriod(false, 2)).toBeUndefined()
  })
})

describe("createClock", () => {
  test("ticks on its period and stops when disposed", async () => {
    const seen: number[] = []
    let dispose = (): void => {}
    solid.createRoot((stop) => {
      dispose = stop
      const now = createClock(() => 5)
      solid.createEffect(() => seen.push(now()))
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const ticks = seen.length
    dispose()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(ticks).toBeGreaterThan(1)
    expect(seen.length).toBe(ticks)
  })
})
