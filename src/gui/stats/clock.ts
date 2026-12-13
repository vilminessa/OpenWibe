import { createEffect, createSignal, onCleanup } from "solid-js"

/** How often an elapsed readout ticks: once a second while something runs on screen, else never. */
export function tickPeriod(visible: boolean, running: number): number | undefined {
  return visible && running > 0 ? 1000 : undefined
}

/**
 * A reactive "now" in milliseconds. It ticks every `period()` milliseconds while that returns a period, and stops
 * when it returns undefined (nothing running, or the view is hidden), so a hidden panel holds no timer. The interval
 * follows the period: a change tears the old one down and starts a new one.
 */
export function createClock(period: () => number | undefined): () => number {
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
