import { createSignal } from "solid-js"
import { en } from "./i18n/en"
import { ru } from "./i18n/ru"

/** The languages the plugin's own copy ships in. */
export type CopyLocale = "en" | "ru"

/** Values for the `{{name}}` placeholders of a message. */
export type CopyParams = Record<string, string | number | boolean>

/** The message catalogs, by locale. */
const CATALOGS: Record<CopyLocale, Readonly<Record<string, string>>> = { en, ru }

/**
 * The language the plugin's copy shows in: the user's choice, or the app's language when there is none (Russian
 * for any `ru` locale, English otherwise).
 */
export function resolveLocale(host: string, chosen: CopyLocale | undefined): CopyLocale {
  return chosen ?? (host.toLowerCase().startsWith("ru") ? "ru" : "en")
}

/**
 * The plural category of a count. English tells one from the rest; Russian follows its standard rules, folded
 * into the two forms the catalogs define: `one` for 1, 21, 31… (but not 11), `other` for everything else.
 */
export function pluralForm(locale: CopyLocale, count: number): "one" | "other" {
  if (locale === "en") return count === 1 ? "one" : "other"
  const n = Math.abs(count)
  return n % 10 === 1 && n % 100 !== 11 ? "one" : "other"
}

/** The message a catalog defines for a key, or undefined when it does not define it. */
export function lookup(locale: CopyLocale, key: string): string | undefined {
  return CATALOGS[locale][key]
}

/** Fills the `{{name}}` placeholders of a message; a placeholder without a value stays as written. */
function interpolate(message: string, params?: CopyParams): string {
  if (params === undefined) return message
  return message.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
    const value = params[name]
    return value === undefined ? placeholder : String(value)
  })
}

/**
 * Translates a key in a locale, filling its placeholders. A key the catalog lacks is read from the fallback
 * lookup, and then shown as the key itself.
 */
export function translate(
  locale: CopyLocale,
  key: string,
  params?: CopyParams,
  fallback?: (key: string) => string,
): string {
  const message = lookup(locale, key) ?? fallback?.(key) ?? key
  return interpolate(message, params)
}

/** The app's interface language, as the host reports it; pointed at the host by `configureCopy`. */
let hostLocale: () => string = () => "en"

/** The user's language choice; undefined follows the app's language. */
const [override, setOverride] = createSignal<CopyLocale>()

/** Points the copy at the host's interface language; called once by the window setup. */
export function configureCopy(host: () => string): void {
  hostLocale = host
}

/**
 * Applies the saved language choice to the copy. The settings store stays the source of truth: the window setup
 * binds it to this signal, so the Settings view writes the store, never the signal.
 */
export function setCopyLocale(locale: CopyLocale | undefined): void {
  setOverride(locale)
}

/** The language the copy currently shows in. Reactive: it reads the host locale and the saved choice. */
export function copyLocale(): CopyLocale {
  return resolveLocale(hostLocale(), override())
}

/** Translates a key in the current language. Reactive in JSX, so a language change re-renders it. */
export function t(key: string, params?: CopyParams): string {
  return translate(copyLocale(), key, params)
}

/**
 * Translates a count-sensitive message: the `.one`/`.other` form of the key for the count (falling back to
 * `.other` when the language or catalog lacks that form), with `{{count}}` set.
 */
export function plural(key: string, count: number, params?: CopyParams): string {
  const locale = copyLocale()
  const values: CopyParams = { ...params, count }
  const message = lookup(locale, `${key}.${pluralForm(locale, count)}`) ?? lookup(locale, `${key}.other`)
  return message === undefined ? translate(locale, key, values) : interpolate(message, values)
}
