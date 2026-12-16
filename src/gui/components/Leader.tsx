import type { JSX } from "solid-js"

/**
 * The dotted leader that fills the gap between a row's left text and its right column. It takes the free space
 * of a flex row and draws nothing until it is wide enough to read (see LEADER_STYLE), and it is decorative only.
 */
export function Leader(): JSX.Element {
  return (
    <span class="ow-leader" aria-hidden="true">
      <span class="ow-leader-line" />
    </span>
  )
}
