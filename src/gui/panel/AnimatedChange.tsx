import type { JSX } from "solid-js"
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js"
import { deltaTransition, shouldReset } from "./rows"

/** Fallback for removing a leaving layer: a little longer than its 240ms CSS animation, for when no event fires. */
const LEAVE_MS = 280

/** The last value each counter identity showed, so a marker that comes back can animate in. */
const lastValues = new Map<string, number>()

/** The memory is a cache, not a record: past this many identities the least recently seen are dropped. */
const LAST_VALUES_LIMIT = 2000

/** Remembers a counter's value under its identity, keeping the map bounded by dropping the oldest entries. */
function remember(identity: string, value: number): void {
  // Re-inserting moves the identity to the end, so the map's first entries are the least recently seen.
  lastValues.delete(identity)
  lastValues.set(identity, value)
  while (lastValues.size > LAST_VALUES_LIMIT) {
    const oldest = lastValues.keys().next()
    if (oldest.done) return
    lastValues.delete(oldest.value)
  }
}

/** How a shown layer animates in: after a value change, or after its marker was absent. */
type Entering = "change" | "appear"

/** One rendered value: the number and how it enters, if it animates. */
interface Layer {
  value: number
  entering?: Entering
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
 *
 * A marker that disappears (its change was committed or reverted) and comes back keeps its last value in a
 * module-level memory, so the reappearing count plays the gentler `ow-delta-enter` animation. A first appearance
 * has no previous value and shows without animating, which keeps the first tree render quiet.
 */
export function AnimatedChange(props: {
  value: number
  identity: string
  prefix?: "+" | "−"
  class?: string
}): JSX.Element {
  // What the memory keys on: the row and which count it is (additions or deletions).
  const memoryKey = (): string => `${props.identity}\n${props.prefix ?? ""}`
  const lastShown = lastValues.get(memoryKey())
  const [shown, setShown] = createSignal<Layer>(
    lastShown !== undefined && lastShown !== props.value
      ? { value: props.value, entering: "appear" }
      : { value: props.value },
  )
  remember(memoryKey(), props.value)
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
    setShown({ value })
    remember(memoryKey(), value)
  }

  /** Shows a changed value: the next one animates in, the previous one animates out unless it is zero. */
  const animate = (previous: number, next: number): void => {
    const transition = deltaTransition(previous, next)
    setShown({ value: transition.shown, entering: "change" })
    remember(memoryKey(), transition.shown)
    clear()
    // Zero renders as nothing, so a zero previous value has no leaving layer worth drawing.
    if (transition.leaving === undefined || transition.leaving === 0) {
      setLeaving(undefined)
      return
    }
    setLeaving({ value: transition.leaving })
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
  const layerClass = (layer: Layer): string => {
    if (layer.entering === undefined) return "ow-delta-layer"
    return layer.entering === "appear" ? "ow-delta-layer ow-delta-enter" : "ow-delta-layer ow-delta-entering"
  }

  return (
    <span class={className()}>
      <span class="ow-delta-placeholder" aria-hidden="true">
        {format(shown().value, props.prefix)}
      </span>
      <Show when={shown()} keyed>
        {(layer) => <span class={layerClass(layer)}>{format(layer.value, props.prefix)}</span>}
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
