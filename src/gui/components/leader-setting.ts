import { createEffect, createSignal, on } from "solid-js"

/** Whether rows draw their dotted leader lines; pointed at the settings store by `configureLeaders`. */
const [leadersEnabled, setLeadersEnabled] = createSignal(true)

/**
 * Points the leader lines at a saved setting. An absent value is the default: the leaders are on unless they
 * were explicitly turned off. The effect runs at once, so a saved choice applies before the first paint, and
 * again whenever the setting changes, so every row follows it live.
 */
export function configureLeaders(source: () => boolean | undefined): void {
  createEffect(on(source, (value) => setLeadersEnabled(value !== false)))
}

/** Whether rows draw their leader lines. Reactive: it reads the configured setting. */
export function leadersOn(): boolean {
  return leadersEnabled()
}
