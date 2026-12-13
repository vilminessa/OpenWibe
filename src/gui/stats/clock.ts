import type { Accessor } from "solid-js"
import { createContext, createEffect, createSignal, onCleanup, useContext } from "solid-js"

/** How often an elapsed readout ticks: once a second while something runs on screen, else never. */
export function tickPeriod(visible: boolean, running: number): number | undefined {
  return visible && running > 0 ? 1000 : undefined
}

/**
 * A reactive "now" in milliseconds. It ticks every `period()` milliseconds while that returns a period, and stops
 * when it returns undefined (nothing running, or the view is hidden), so a hidden panel holds no timer. The interval
 * follows the period: a change tears the old one down and starts a new one.
 */
export function createClock(period: () => number | undefined): Accessor<number> {
  const [now, setNow] = createSignal(Date.now())
  createEffect(() => {
    const milliseconds = period()
    if (milliseconds === undefined) return
    // Catch up at once when the clock starts, so a reveal does not show the last tick from before it hid.
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), milliseconds)
    onCleanup(() => clearInterval(timer))
  })
  return now
}

/** A shared clock: one timer for every elapsed readout under a view, ticking while any of them has running work. */
export interface ClockHub {
  /** A reactive "now" in milliseconds. */
  now: Accessor<number>
  /** Reports running work under the hub; returns the release. The hub ticks while any report is positive. */
  hold(running: Accessor<number>): () => void
}

/** The hub around a render, if any: views under it share one timer instead of starting their own. */
export const ClockContext = createContext<ClockHub>()

/**
 * Creates a view's hub: one clock for the view and everything under it. It ticks while the view is visible and
 * anything under it reported running work, so a hidden view or an idle one holds no timer.
 */
export function createClockHub(visible: Accessor<boolean>): ClockHub {
  const [sources, setSources] = createSignal<readonly Accessor<number>[]>([])
  const running = () => sources().reduce((sum, source) => sum + source(), 0)
  const now = createClock(() => tickPeriod(visible(), running()))
  const hold = (source: Accessor<number>): (() => void) => {
    setSources((list) => [...list, source])
    return () => setSources((list) => list.filter((entry) => entry !== source))
  }
  return { now, hold }
}

/**
 * The "now" of the hub around the render, or a clock of the caller's own when outside one. The caller's running work
 * is reported to the hub, so its timer also ticks for this view's elapsed readouts; outside one, the fallback clock
 * follows the same period.
 */
export function useNow(running: Accessor<number>, visible: Accessor<boolean> = () => true): Accessor<number> {
  const hub = useContext(ClockContext)
  if (hub === undefined) return createClock(() => tickPeriod(visible(), running()))
  const release = hub.hold(running)
  onCleanup(release)
  return hub.now
}
