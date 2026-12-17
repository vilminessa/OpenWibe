import { createEffect, createSignal, on } from "solid-js"

/** Whether zero-valued indicators are hidden; pointed at the settings store by `configureZeroDisplay`. */
const [hideZerosEnabled, setHideZerosEnabled] = createSignal(true)

/**
 * Points the zero display at a saved setting. An absent value is the default: zeros are hidden unless they were
 * explicitly asked for. The effect runs at once, so a saved choice applies before the first paint, and again
 * whenever the setting changes, so every indicator follows it live.
 */
export function configureZeroDisplay(source: () => boolean | undefined): void {
  createEffect(on(source, (value) => setHideZerosEnabled(value !== false)))
}

/** Whether zero-valued indicators are hidden. Reactive: it reads the configured setting. */
export function hideZeros(): boolean {
  return hideZerosEnabled()
}

/**
 * Whether an indicator with this value shows: a positive value always does, and a zero only while zeros are shown.
 */
export function shown(value: number, hideZero: boolean): boolean {
  return value > 0 || !hideZero
}
