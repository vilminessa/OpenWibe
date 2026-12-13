import type { JSX } from "solid-js"
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js"
import { deltaTransition, shouldReset } from "./rows"

/** Fallback for removing a leaving layer: a little longer than its 240ms CSS animation, for when no event fires. */
const LEAVE_MS = 280

/** One rendered value: the number and whether its element plays the entering animation. */
interface Layer {
  value: number
  animated: boolean
}

/** A counter value as the tree renders it: zero is blank, like the static markers were. */
function format(value: number, prefix: "+" | "−" | undefined): string {
  if (value === 0) return ""
  return prefix === undefined ? String(value) : `${prefix}${value}`
}

/**
 * A line count that animates its updates: the new value flashes in and the old one flies up and fades out. An
 * invisible placeholder holds the current value's width, so the right column does not jump. Zero renders nothing.
 * Both animations are dropped under `prefers-reduced-motion: reduce`.
 *
 * `identity` names what the value belongs to (a row's path). The tree renders its rows by index, so after an
 * insert or delete a row component can be reused for another file; when the identity changes the counter resets
 * to the next value without animating, and a previous value never flies out of another file's row.
 */
export function AnimatedChange(props: {
  value: number
  identity: string
  prefix?: "+" | "−"
  class?: string
}): JSX.Element {
  const [shown, setShown] = createSignal<Layer>({ value: props.value, animated: false })
  const [leaving, setLeaving] = createSignal<Layer | undefined>(undefined)
  let timer: ReturnType<typeof setTimeout> | undefined

  const clear = (): void => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  onCleanup(clear)

  /** Shows a value as it is: no entering animation and no leaving layer, for a first mount or a reused row. */
  const reset = (value: number): void => {
    clear()
    setLeaving(undefined)
    setShown({ value, animated: false })
  }

  /** Shows a changed value: the next one animates in, the previous one animates out unless it is zero. */
  const animate = (previous: number, next: number): void => {
    const transition = deltaTransition(previous, next)
    setShown({ value: transition.shown, animated: true })
    clear()
    // Zero renders as nothing, so a zero previous value has no leaving layer worth drawing.
    if (transition.leaving === undefined || transition.leaving === 0) {
      setLeaving(undefined)
      return
    }
    setLeaving({ value: transition.leaving, animated: true })
    timer = setTimeout(() => {
      timer = undefined
      setLeaving(undefined)
    }, LEAVE_MS)
  }

  const finishLeave = (): void => {
    clear()
    setLeaving(undefined)
  }

  createEffect(
    on(
      () => ({ identity: props.identity, value: props.value }),
      (next, previous) => {
        if (previous === undefined) return
        if (shouldReset(previous.identity, next.identity)) {
          reset(next.value)
          return
        }
        if (previous.value === next.value) return
        animate(previous.value, next.value)
      },
      { defer: true },
    ),
  )

  const className = (): string => (props.class === undefined ? "ow-delta" : `ow-delta ${props.class}`)

  return (
    <span class={className()}>
      <span class="ow-delta-placeholder" aria-hidden="true">
        {format(shown().value, props.prefix)}
      </span>
      <Show when={shown()} keyed>
        {(layer) => (
          <span class={layer.animated ? "ow-delta-layer ow-delta-entering" : "ow-delta-layer"}>
            {format(layer.value, props.prefix)}
          </span>
        )}
      </Show>
      <Show when={leaving()} keyed>
        {(layer) => (
          <span class="ow-delta-layer ow-delta-leaving" aria-hidden="true" onAnimationEnd={finishLeave}>
            {format(layer.value, props.prefix)}
          </span>
        )}
      </Show>
    </span>
  )
}
