import { Store } from "@opencode/plugin/gui"
import { Schema } from "effect"

/**
 * The plugin's own settings, one value for the app: the language of the OpenWibe copy, or none to follow the app's
 * language, whether the widget's background is blurred, whether rows draw their dotted leader lines, whether
 * zero-valued indicators are hidden, and whether the git tree refreshes itself and how often. Every field is
 * optional, so a value saved before it existed still parses; an absent `blur` means the blur is on, an absent
 * `leaders` means the leaders are on, an absent `hideZero` means zeros are hidden, an absent `gitAutoRefresh` means
 * it is on, and an absent `gitRefreshMs` means {@link GIT_REFRESH_DEFAULT_MS}.
 */
export const SettingsSchema = Schema.Struct({
  locale: Schema.optional(Schema.Literals(["en", "ru"])),
  blur: Schema.optional(Schema.Boolean),
  leaders: Schema.optional(Schema.Boolean),
  hideZero: Schema.optional(Schema.Boolean),
  gitAutoRefresh: Schema.optional(Schema.Boolean),
  gitRefreshMs: Schema.optional(Schema.Number),
})

/** The saved settings. */
export type SettingsState = (typeof SettingsSchema)["Type"]

/** The git tree's refresh interval when none is saved, in milliseconds. */
export const GIT_REFRESH_DEFAULT_MS = 3000

/** The shortest refresh interval a saved value may ask for, in milliseconds. */
export const GIT_REFRESH_MIN_MS = 1000

/** The longest refresh interval a saved value may ask for, in milliseconds. */
export const GIT_REFRESH_MAX_MS = 60000

/** The refresh intervals the settings view offers, in milliseconds. */
export const GIT_REFRESH_PRESETS = [1000, 3000, 5000, 10000] as const

/**
 * Whether the git tree refreshes itself. An absent value is the default: it refreshes unless it was explicitly
 * turned off.
 */
export function gitAutoRefreshEnabled(saved: boolean | undefined): boolean {
  return saved !== false
}

/**
 * The git tree's refresh interval: a saved value that is finite and within
 * [{@link GIT_REFRESH_MIN_MS}, {@link GIT_REFRESH_MAX_MS}], rounded to a whole second, or
 * {@link GIT_REFRESH_DEFAULT_MS} for an absent, out-of-range or non-finite value.
 */
export function gitRefreshInterval(saved: number | undefined): number {
  if (saved === undefined || !Number.isFinite(saved)) return GIT_REFRESH_DEFAULT_MS
  if (saved < GIT_REFRESH_MIN_MS || saved > GIT_REFRESH_MAX_MS) return GIT_REFRESH_DEFAULT_MS
  return Math.round(saved / 1000) * 1000
}

/** The settings store, declared in the plugin definition and bound in the window setup. */
export const settings = Store.global(SettingsSchema, {})
