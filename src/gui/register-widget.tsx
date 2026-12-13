import type { Persisted, SetupContext } from "@opencode/plugin/gui"
import { Command, Slot, Style } from "@opencode/plugin/gui"
import type { definition } from "./definition"
import type { WidgetState } from "./widget/store"
import { STYLE } from "./widget/style"
import { WibeWidget } from "./widget/WibeWidget"

/** The floating widget's global store, as the plugin definition declares it. */
export function widgetStore(ctx: SetupContext<typeof definition>): Persisted<WidgetState, WidgetState> {
  return ctx.stores.widget
}

/** Opens the widget when it is closed and closes it when it is open. */
export function toggleWidget(ctx: SetupContext<typeof definition>): void {
  widgetStore(ctx).update((draft) => {
    draft.open = !draft.open
  })
}

/**
 * Registers the floating OpenWibe widget: its style, its slot at the bottom of the window, and the palette command
 * that toggles it.
 */
export function registerWidget(ctx: SetupContext<typeof definition>): void {
  ctx.add(Style, STYLE)
  ctx.add(Slot, {
    at: "window.bottom",
    order: 100,
    render: () => <WibeWidget widget={widgetStore(ctx)} />,
  })
  ctx.add(Command, () => ({
    id: "toggle-widget",
    title: ctx.t("command.toggleWidget"),
    run: () => toggleWidget(ctx),
  }))
}
