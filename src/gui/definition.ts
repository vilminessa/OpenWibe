import { Plugin } from "@opencode/plugin/gui"
import { en } from "./i18n/en"
import { ru } from "./i18n/ru"

/**
 * The GUI declarations of OpenWibe: its copy (and, later, icons and stores). The setups live in `window.tsx`, so they
 * stay typed from this definition.
 */
export const definition = Plugin.define({
  i18n: { en, ru },
})
