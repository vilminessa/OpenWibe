/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { createPoll } from "./poll"

/**
 * A manual clock: `schedule` arms a tick, `advance` moves time and runs the ticks that came due in due order,
 * and `pending` counts the timers still armed. A tick armed while advancing waits for the next advance.
 */
function fakeClock() {
  let now = 0
  let next = 0
  const timers = new Map<number, { due: number; tick: () => void }>()
  return {
    schedule: (tick: () => void, ms: number): number => {
      const id = ++next
      timers.set(id, { due: now + ms, tick })
      return id
    },
    cancel: (handle: unknown): void => {
      timers.delete(handle as number)
    },
    advance: (ms: number): void => {
      now += ms
      const due = [...timers].sort((left, right) => left[1].due - right[1].due)
      for (const [id, timer] of due) {
        if (timer.due > now) continue
        timers.delete(id)
        timer.tick()
      }
    },
    pending: (): number => timers.size,
  }
}

describe("createPoll", () => {
  test("ticks every interval while enabled", () => {
    const clock = fakeClock()
    let calls = 0
    const poll = createPoll(() => calls++, 10, () => true, clock.schedule, clock.cancel)
    expect(calls).toBe(0)
    clock.advance(10)
    expect(calls).toBe(1)
    clock.advance(10)
    expect(calls).toBe(2)
    clock.advance(5)
    expect(calls).toBe(2)
    poll.dispose()
  })

  test("a poll created while disabled never starts", () => {
    const clock = fakeClock()
    let calls = 0
    let on = false
    const poll = createPoll(() => calls++, 10, () => on, clock.schedule, clock.cancel)
    expect(clock.pending()).toBe(0)
    clock.advance(30)
    expect(calls).toBe(0)
    // It does not wake up by itself when the condition comes back; the caller recreates it.
    on = true
    clock.advance(30)
    expect(calls).toBe(0)
    expect(clock.pending()).toBe(0)
    poll.dispose()
  })

  test("stops once the condition turns off", () => {
    const clock = fakeClock()
    let calls = 0
    let on = true
    const poll = createPoll(() => calls++, 10, () => on, clock.schedule, clock.cancel)
    clock.advance(10)
    expect(calls).toBe(1)
    on = false
    // The armed wake-up runs, sees the condition off, and arms nothing.
    clock.advance(10)
    expect(calls).toBe(1)
    expect(clock.pending()).toBe(0)
    clock.advance(100)
    expect(calls).toBe(1)
    poll.dispose()
  })

  test("dispose cancels the pending tick and is idempotent", () => {
    const clock = fakeClock()
    let calls = 0
    const poll = createPoll(() => calls++, 10, () => true, clock.schedule, clock.cancel)
    clock.advance(5)
    expect(clock.pending()).toBe(1)
    poll.dispose()
    expect(clock.pending()).toBe(0)
    poll.dispose()
    clock.advance(100)
    expect(calls).toBe(0)
  })

  test("dispose from inside fn stops the loop", () => {
    const clock = fakeClock()
    let calls = 0
    const poll = createPoll(
      () => {
        calls++
        poll.dispose()
      },
      10,
      () => true,
      clock.schedule,
      clock.cancel,
    )
    clock.advance(10)
    expect(calls).toBe(1)
    expect(clock.pending()).toBe(0)
    clock.advance(100)
    expect(calls).toBe(1)
  })

  test("keeps a single timer", () => {
    const clock = fakeClock()
    let calls = 0
    const poll = createPoll(() => calls++, 10, () => true, clock.schedule, clock.cancel)
    expect(clock.pending()).toBe(1)
    clock.advance(10)
    expect(clock.pending()).toBe(1)
    expect(calls).toBe(1)
    clock.advance(10)
    expect(clock.pending()).toBe(1)
    expect(calls).toBe(2)
    poll.dispose()
  })

  test("an exception from fn does not stop the loop", () => {
    const clock = fakeClock()
    let calls = 0
    let fail = true
    const poll = createPoll(
      () => {
        calls++
        if (fail) throw new Error("boom")
      },
      10,
      () => true,
      clock.schedule,
      clock.cancel,
    )
    expect(() => clock.advance(10)).toThrow("boom")
    expect(calls).toBe(1)
    expect(clock.pending()).toBe(1)
    fail = false
    clock.advance(10)
    expect(calls).toBe(2)
    poll.dispose()
  })
})
