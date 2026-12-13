/**
 * Short number formatting for the stats strip. Intl formatters are expensive to build, so each locale's formatter is
 * kept and reused instead of being created per readout.
 */

const tokenFormats = new Map<string, Intl.NumberFormat>()
const usdFormats = new Map<string, Intl.NumberFormat>()

function tokenFormat(locale: string): Intl.NumberFormat {
  let format = tokenFormats.get(locale)
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    tokenFormats.set(locale, format)
  }
  return format
}

function usdFormat(locale: string): Intl.NumberFormat {
  let format = usdFormats.get(locale)
  if (format === undefined) {
    format = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" })
    usdFormats.set(locale, format)
  }
  return format
}

/** The units a token count shortens to, largest first. */
const TOKEN_UNITS = [
  { factor: 1_000_000_000, suffix: "B" },
  { factor: 1_000_000, suffix: "M" },
  { factor: 1_000, suffix: "k" },
] as const

/**
 * A token count in short notation: `999`, `12.3k`, `1.2M`. The scaled value is rounded to one decimal before the
 * unit is settled, so 999_950 reads as `1M` instead of `1000k`.
 */
export function formatTokens(value: number, locale: string): string {
  const abs = Math.abs(value)
  let index = TOKEN_UNITS.findIndex((unit) => abs >= unit.factor)
  if (index === -1) return tokenFormat(locale).format(value)
  // Rounding can lift a value to the next unit's start (999.95k rounds to 1000k): promote it while it does.
  while (index > 0 && Math.round((abs / TOKEN_UNITS[index].factor) * 10) / 10 >= 1000) index -= 1
  const unit = TOKEN_UNITS[index]
  return `${tokenFormat(locale).format(value / unit.factor)}${unit.suffix}`
}

/**
 * A dollar amount with the currency's two decimals: `$0.42`. A positive amount below one cent reads as `<$0.01`, so a
 * nearly free run does not show as `$0.00`.
 */
export function formatUSD(value: number, locale: string): string {
  if (value > 0 && value < 0.01) return `<${usdFormat(locale).format(0.01)}`
  return usdFormat(locale).format(value)
}

/** The unit names and the number-unit separator of a duration, from the interface language. */
export interface DurationLabels {
  d: string
  h: string
  m: string
  s: string
  separator: string
}

/**
 * A duration in at most two units, largest first: `12s`, `4m 12s`, `1h 23m`, `2d 4h`. The labels come from the
 * interface language, and a negative duration reads as zero.
 */
export function formatDuration(ms: number, labels: DurationLabels): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3_600)
  const minutes = Math.floor((total % 3_600) / 60)
  const seconds = total % 60
  let parts: Array<[number, string]>
  if (days > 0) {
    parts = [
      [days, labels.d],
      [hours, labels.h],
    ]
  } else if (hours > 0) {
    parts = [
      [hours, labels.h],
      [minutes, labels.m],
    ]
  } else if (minutes > 0) {
    parts = [
      [minutes, labels.m],
      [seconds, labels.s],
    ]
  } else {
    parts = [[seconds, labels.s]]
  }
  // Each unit reads as number + separator + name; the two units are kept apart by a space.
  return parts.map(([value, unit]) => `${value}${labels.separator}${unit}`).join(" ")
}
