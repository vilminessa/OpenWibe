import { Plugin } from "@opencode/plugin/gui"
import { en } from "./i18n/en"
import { ru } from "./i18n/ru"
import { settings } from "./settings/store"
import { widget } from "./widget/store"

/**
 * The GUI declarations of OpenWibe: its copy, the floating widget's store and the plugin's own settings. The
 * setups live in `window.tsx`, so they stay typed from this definition.
 */
export const definition = Plugin.define({
  i18n: { en, ru },
  stores: { widget, settings },
})
