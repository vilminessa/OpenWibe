/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { Data } from "@opencode/client/solid"
import { mockSolidClient } from "../test-solid"
import type { SpeedReading, SpeedSample } from "./speed"

const solid = await mockSolidClient()
const { configureSpeeds, movingSpeed, pushSample, resetSpeedsForTests, speedOf, useSpeeds } = await import("./speed")

const sample = (at: number, output: number): SpeedSample => ({ at, output })
const reading = (tokensPerSecond: number): SpeedReading => ({ tokensPerSecond, sampledAt: 1_000 })

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

interface UsageEvent {
  data: { sessionID: string; tokens?: { output: number } }
}

/** A server Data stub whose usage events the test emits by hand. */
function fakeData(): {
  data: Data
  emit(sessionID: string, output: number, withTokens?: boolean): void
  listeners(): number
} {
  const handlers = new Set<(event: UsageEvent) => void>()
  const outputs = new Map<string, number>()
  const data = {
    on: (type: string, handler: (event: UsageEvent) => void) => {
      if (type !== "session.usage.updated") return () => {}
      handlers.add(handler)
      return () => {
        handlers.delete(handler)
      }
    },
    session: {
      get: (id: string) => ({
        id,
        tokens: { input: 0, output: outputs.get(id) ?? 0, reasoning: 0, cache: { read: 0, write: 0 } },
      }),
    },
  } as unknown as Data
  return {
    data,
    emit: (sessionID, output, withTokens = true) => {
      outputs.set(sessionID, output)
      const event: UsageEvent = withTokens ? { data: { sessionID, tokens: { output } } } : { data: { sessionID } }
      for (const handler of [...handlers]) handler(event)
    },
    listeners: () => handlers.size,
  }
}

describe("pushSample", () => {
  test("keeps the newest samples in arrival order up to the limit", () => {
    let samples: SpeedSample[] = []
    for (let index = 0; index < 10; index += 1) samples = pushSample(samples, sample(index, index * 10), 3)
    expect(samples).toEqual([sample(7, 70), sample(8, 80), sample(9, 90)])
  })

  test("keeps eight by default", () => {
    let samples: SpeedSample[] = []
    for (let index = 0; index < 12; index += 1) samples = pushSample(samples, sample(index, index))
    expect(samples.length).toBe(8)
    expect(samples[0]).toEqual(sample(4, 4))
  })

  test("does not mutate the input", () => {
    const before = [sample(0, 0)]
    pushSample(before, sample(1, 1))
    expect(before).toEqual([sample(0, 0)])
  })
})

describe("speedOf", () => {
  test("averages the output growth over the samples' time", () => {
    expect(speedOf([sample(1_000, 100), sample(2_000, 200)], 2_000)).toEqual({
      tokensPerSecond: 100,
      sampledAt: 2_000,
    })
  })

  test("ignores samples outside the window", () => {
    const samples = [sample(0, 0), sample(10_000, 50), sample(20_000, 100)]
    expect(speedOf(samples, 20_000, 15_000)).toEqual({ tokensPerSecond: 5, sampledAt: 20_000 })
  })

  test("needs at least two samples", () => {
    expect(speedOf([], 0)).toBeUndefined()
    expect(speedOf([sample(1_000, 100)], 1_000)).toBeUndefined()
  })

  test("drops a reading whose newest sample is stale", () => {
    expect(speedOf([sample(0, 0), sample(1_000, 100)], 12_000)).toBeUndefined()
  })

  test("does not divide by a zero time span", () => {
    expect(speedOf([sample(1_000, 10), sample(1_000, 20)], 1_000)).toBeUndefined()
  })

  test("reads a shrinking output as zero, not a negative speed", () => {
    expect(speedOf([sample(0, 100), sample(1_000, 50)], 1_000)?.tokensPerSecond).toBe(0)
  })
})

describe("movingSpeed", () => {
  test("shows a reading only while tokens are generated", () => {
    expect(movingSpeed(undefined)).toBeUndefined()
    expect(movingSpeed(reading(0))).toBeUndefined()
    expect(movingSpeed(reading(12))).toEqual(reading(12))
  })

  test("hides the zero reading of a session whose output did not grow", () => {
    const stopped = speedOf([sample(0, 100), sample(1_000, 100)], 1_000)
    expect(stopped?.tokensPerSecond).toBe(0)
    expect(movingSpeed(stopped)).toBeUndefined()
  })
})

describe("configureSpeeds", () => {
  test("keeps one series per session and releases its subscription with the owner", async () => {
    resetSpeedsForTests()
    const fake = fakeData()
    let dispose = (): void => {}
    solid.createRoot((stop) => {
      dispose = stop
      configureSpeeds(() => fake.data)
    })
    fake.emit("a", 100)
    await wait(25)
    fake.emit("a", 200)
    await wait(25)
    fake.emit("b", 10)
    await wait(25)
    fake.emit("b", 20)
    const speeds = useSpeeds()
    expect(speeds.speed("a")?.tokensPerSecond).toBeGreaterThan(0)
    expect(speeds.speed("b")?.tokensPerSecond).toBeGreaterThan(0)
    expect(speeds.speed("c")).toBeUndefined()
    expect(fake.listeners()).toBe(1)
    dispose()
    expect(fake.listeners()).toBe(0)
    resetSpeedsForTests()
  })

  test("falls back to the synced session when the event carries no tokens", async () => {
    resetSpeedsForTests()
    const fake = fakeData()
    let dispose = (): void => {}
    solid.createRoot((stop) => {
      dispose = stop
      configureSpeeds(() => fake.data)
    })
    fake.emit("a", 40, false)
    await wait(25)
    fake.emit("a", 80, false)
    expect(useSpeeds().speed("a")?.tokensPerSecond).toBeGreaterThan(0)
    dispose()
    resetSpeedsForTests()
  })

  test("a series survives the remount of the view that reads it", async () => {
    resetSpeedsForTests()
    const fake = fakeData()
    // The plugin owner configures the sampler once and keeps it across every mount of the agents view.
    let disposeOwner = (): void => {}
    solid.createRoot((stop) => {
      disposeOwner = stop
      configureSpeeds(() => fake.data)
    })
    const mountReader = (): { speed: () => number | undefined; dispose: () => void } => {
      let read: () => number | undefined = () => undefined
      let dispose = (): void => {}
      solid.createRoot((stop) => {
        dispose = stop
        const speeds = useSpeeds()
        read = () => speeds.speed("a")?.tokensPerSecond
      })
      return { speed: () => read(), dispose }
    }
    fake.emit("a", 100)
    await wait(25)
    fake.emit("a", 200)
    const first = mountReader()
    expect(first.speed()).toBeGreaterThan(0)
    // The tab is switched away: the view unmounts, but the sampler and its series stay with the plugin.
    first.dispose()
    const second = mountReader()
    expect(second.speed()).toBeGreaterThan(0)
    second.dispose()
    disposeOwner()
    resetSpeedsForTests()
  })
})
