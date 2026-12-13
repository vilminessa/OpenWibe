import type { Accessor } from "solid-js"
import { createEffect, createSignal } from "solid-js"

/**
 * Follows `source`, but a value reaches the result only after it stayed for `ms`. A quick switch cancels the pending
 * value's timer, so a request keyed by the result runs for the last choice only. Undefined clears the result.
 */
export function debounced<T>(source: Accessor<T | undefined>, ms: number): Accessor<T | undefined> {
  const [value, setValue] = createSignal<T | undefined>()
  createEffect(
    () => source(),
    (next) => {
      if (next === undefined) {
        setValue(undefined)
        return
      }
      const timer = setTimeout(() => setValue(() => next), ms)
      return () => clearTimeout(timer)
    },
  )
  return value
}
