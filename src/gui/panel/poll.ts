/** Schedules one tick after `ms` and returns the handle `cancel` takes. */
export type PollSchedule = (tick: () => void, ms: number) => unknown
/** Cancels a handle returned by a `PollSchedule`. */
export type PollCancel = (handle: unknown) => void

/** A running poll, stopped with `dispose`. */
export interface Poll {
  /** Cancels the pending tick; nothing runs afterwards. Idempotent. */
  dispose: () => void
}

/**
 * A self-rescheduling timer for a light polling fallback: `fn` runs every `ms`, but only while `enabled()` is
 * true. It owns a single timer and is pure, so tests drive it with a fake clock.
 *
 * - The next tick is armed only if `enabled()` is true after `fn` ran. Once the condition turns false the loop
 *   ends after at most one wake-up that does nothing. A poll created while disabled never starts: recreate it
 *   when the condition comes back (the caller that owns the condition does that reactively).
 * - Ticks never overlap: `fn` runs to completion before the next timer is armed, and at most one timer is
 *   pending at a time.
 * - An exception from `fn` propagates, but does not end the loop: the next tick is still armed, so one bad run
 *   does not silently stop the polling.
 * - `dispose()` cancels the pending timer.
 *
 * `schedule` and `cancel` default to the global timers and are injectable for tests.
 */
export function createPoll(
  fn: () => void,
  ms: number,
  enabled: () => boolean,
  schedule: PollSchedule = setTimeout,
  cancel: PollCancel = clearTimeout as PollCancel,
): Poll {
  let handle: unknown
  let disposed = false

  const tick = (): void => {
    handle = undefined
    if (disposed || !enabled()) return
    try {
      fn()
    } finally {
      // Arm the next tick even when fn throws, but never after a dispose or a disabled condition.
      if (!disposed && enabled()) handle = schedule(tick, ms)
    }
  }

  if (enabled()) handle = schedule(tick, ms)

  return {
    dispose: () => {
      disposed = true
      if (handle === undefined) return
      cancel(handle)
      handle = undefined
    },
  }
}
