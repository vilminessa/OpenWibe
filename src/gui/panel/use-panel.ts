import type { PanelFrame } from "@opencode/plugin/gui"
import { usePanel } from "@opencode/plugin/gui"

/**
 * The panel frame around the current render, or undefined outside a panel render, such as inside the floating
 * widget. `usePanel` throws outside a panel, so its absence is read from that throw.
 */
export function useOptionalPanel(): PanelFrame | undefined {
  try {
    return usePanel()
  } catch {
    return undefined
  }
}
