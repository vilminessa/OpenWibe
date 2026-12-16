import type { JSX } from "solid-js"
import { Show } from "solid-js"
import { leadersOn } from "./leader-setting"

/**
 * The dotted leader that fills the gap between a row's left text and its right column. It takes the free space
 * of a flex row and draws nothing until it is wide enough to read (see LEADER_STYLE), and it is decorative only.
 * It follows the "leader lines" setting and renders nothing when the user turns them off.
 */
export function Leader(): JSX.Element {
  return (
    <Show when={leadersOn()}>
      <span class="ow-leader" aria-hidden="true">
        <span class="ow-leader-line" />
      </span>
    </Show>
  )
}
