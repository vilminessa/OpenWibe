import type { Persisted, SetupContext } from "@opencode/plugin/gui"
import { Command, Slot, Style } from "@opencode/plugin/gui"
import { createEffect, on } from "solid-js"
import { configureLeaders } from "./components/leader-setting"
import { configureZeroDisplay } from "./components/zero-setting"
import { configureCopy, setCopyLocale, t } from "./copy"
import type { definition } from "./definition"
import type { SettingsState } from "./settings/store"
import { configureSpeeds } from "./stats/speed"
import { SETTINGS_STYLE } from "./settings/style"
import type { WidgetState } from "./widget/store"
import { STYLE } from "./widget/style"
import { WibeWidget } from "./widget/WibeWidget"

/** The floating widget's global store, as the plugin definition declares it. */
export function widgetStore(ctx: SetupContext<typeof definition>): Persisted<WidgetState, WidgetState> {
  return ctx.stores.widget
}

/** The plugin settings' global store, as the plugin definition declares it. */
export function settingsStore(ctx: SetupContext<typeof definition>): Persisted<SettingsState, SettingsState> {
  return ctx.stores.settings
}

/** Opens the widget when it is closed and closes it when it is open. */
export function toggleWidget(ctx: SetupContext<typeof definition>): void {
  widgetStore(ctx).update((draft) => {
    draft.open = !draft.open
  })
}

/**
 * Registers the floating OpenWibe widget: its style, its slot at the bottom of the window, and the palette command
 * that toggles it. It also points the plugin's copy at the app's language and follows the saved language choice,
 * so every view re-renders when the language changes.
 */
export function registerWidget(ctx: SetupContext<typeof definition>): void {
  configureCopy(() => ctx.locale.locale())
  // The saved choice is applied before the first paint too: the effect alone would start after it.
  setCopyLocale(ctx.stores.settings.value.locale)
  createEffect(on(() => ctx.stores.settings.value.locale, (locale) => setCopyLocale(locale)))
  configureLeaders(() => ctx.stores.settings.value.leaders)
  configureZeroDisplay(() => ctx.stores.settings.value.hideZero)
  // One speed sampler for the whole window, owned by the plugin rather than by the view that shows it, so switching
  // tabs or remounting the agents view keeps the live readings.
  configureSpeeds(() => ctx.servers.get("sidecar")?.data)
  ctx.add(Style, STYLE)
  ctx.add(Style, SETTINGS_STYLE)
  ctx.add(Slot, {
    at: "window.bottom",
    order: 100,
    render: () => <WibeWidget widget={widgetStore(ctx)} settings={settingsStore(ctx)} />,
  })
  ctx.add(Command, () => ({
    id: "toggle-widget",
    title: t("command.toggleWidget"),
    run: () => toggleWidget(ctx),
  }))
}
