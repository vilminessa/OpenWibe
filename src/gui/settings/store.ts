import { Store } from "@opencode/plugin/gui"
import { Schema } from "effect"

/**
 * The plugin's own settings, one value for the app: the language of the OpenWibe copy, or none to follow the app's
 * language, and whether the widget's background is blurred. Both fields are optional, so a value saved before they
 * existed still parses; an absent `blur` means the blur is on.
 */
export const SettingsSchema = Schema.Struct({
  locale: Schema.optional(Schema.Literals(["en", "ru"])),
  blur: Schema.optional(Schema.Boolean),
})

/** The saved settings. */
export type SettingsState = (typeof SettingsSchema)["Type"]

/** The settings store, declared in the plugin definition and bound in the window setup. */
export const settings = Store.global(SettingsSchema, {})
