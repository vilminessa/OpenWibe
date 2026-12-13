import type { JSX } from "solid-js"
import { Show } from "solid-js"

/** What the badge shows: the number of running subagents, and a compact form without extra chrome. */
export interface SubagentBadgeProps {
  /** The number of running subagents; zero or less renders nothing. */
  count: number
  /** Draws only the number, for narrow places such as a tab strip. */
  compact?: boolean
}

/**
 * A small pill with the number of running subagents. It renders nothing while the count is zero, and follows the
 * count reactively, so a caller can pass a getter-backed value without remounting.
 */
export function SubagentBadge(props: SubagentBadgeProps): JSX.Element {
  return (
    <Show when={props.count > 0}>
      <span
        class={props.compact === true ? "ow-subagent-badge ow-subagent-badge-compact" : "ow-subagent-badge"}
        style="display:inline-flex;align-items:center;gap:0.25em;padding:0 0.45em;border:1px solid currentColor;border-radius:999px;font-size:0.85em;line-height:1.6;opacity:0.85"
      >
        <span aria-hidden="true">●</span>
        <span>{props.count}</span>
      </span>
    </Show>
  )
}
