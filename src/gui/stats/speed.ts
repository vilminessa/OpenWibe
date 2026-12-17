import type { Data } from "@opencode/client/solid"
import { createEffect, createSignal, onCleanup } from "solid-js"

/** One reading of a session's cumulative output tokens at a moment. */
export interface SpeedSample {
  /** When the sample was taken, in milliseconds. */
  at: number
  /** The session's cumulative output tokens at that moment. */
  output: number
}

/** A generation speed: output tokens per second over the sampled window. */
export interface SpeedReading {
  tokensPerSecond: number
  /** When the newest sample of the reading was taken, in milliseconds. */
  sampledAt: number
}

/** The live speeds of a server, one series per session. */
export interface Speeds {
  /** The speed of one session, or undefined while it has none worth showing. */
  speed(sessionID: string): SpeedReading | undefined
}

/** How many samples one session keeps; older ones leave the averaging window anyway. */
export const SPEED_SAMPLES = 8
/** The default averaging window. */
export const SPEED_WINDOW_MS = 30_000
/** A reading is dropped once its newest sample is older than this. */
export const SPEED_STALE_MS = 10_000
/** A quiet session's samples are forgotten once they can no longer make a reading. */
const SPEED_RETENTION_MS = SPEED_WINDOW_MS * 2

/**
 * Appends one sample and keeps at most `limit` of the newest, in arrival order. The input array is not modified, so a
 * caller can hold its previous value while publishing the next.
 */
export function pushSample(
  samples: readonly SpeedSample[],
  sample: SpeedSample,
  limit = SPEED_SAMPLES,
): SpeedSample[] {
  const next = [...samples, sample]
  return next.length > limit ? next.slice(next.length - limit) : next
}

/**
 * The speed a session's samples imply: the output tokens grown between the oldest and the newest sample inside the
 * window, divided by the time between them. Undefined with fewer than two samples in the window, when the newest is
 * stale, or when the samples share one moment (there is nothing to divide by). A shrinking output (a revert) reads
 * as zero instead of a negative speed.
 */
export function speedOf(
  samples: readonly SpeedSample[],
  now: number,
  windowMs = SPEED_WINDOW_MS,
): SpeedReading | undefined {
  const from = now - windowMs
  let first: SpeedSample | undefined
  let last: SpeedSample | undefined
  for (const sample of samples) {
    if (sample.at < from || sample.at > now) continue
    if (first === undefined || sample.at < first.at) first = sample
    if (last === undefined || sample.at >= last.at) last = sample
  }
  if (first === undefined || last === undefined) return undefined
  if (now - last.at > SPEED_STALE_MS) return undefined
  const elapsed = last.at - first.at
  if (elapsed <= 0) return undefined
  const grown = Math.max(0, last.output - first.output)
  return { tokensPerSecond: grown / (elapsed / 1000), sampledAt: last.at }
}

/** How often the active sessions are sampled from the token store, in milliseconds. */
const SAMPLE_MS = 1000

/** The sample series of every session, shared by every view of this window. */
let series = new Map<string, SpeedSample[]>()
/** Bumps on every sample, so a view that reads a speed re-renders when the series changes. */
const [version, setVersion] = createSignal(0)

/** Appends one reading, forgets the series too old to make one, and wakes the views. */
function record(sessionID: string, output: number | undefined, at: number): void {
  if (output === undefined) return
  series.set(sessionID, pushSample(series.get(sessionID) ?? [], { at, output }))
  for (const [id, samples] of series) {
    const newest = samples[samples.length - 1]
    if (newest === undefined || at - newest.at > SPEED_RETENTION_MS) series.delete(id)
  }
  setVersion((value) => value + 1)
}

/**
 * Follows the server's usage events and keeps a short sample series per session, so a view can read any session's
 * generation speed without polling. Each `session.usage.updated` carries the session's tokens; an older server that
 * omits them falls back to the synced session. Usage events are too sparse for a live reading (one long step may not
 * emit any for minutes), so the active sessions are also sampled once a second from the synced token store.
 *
 * Called once from the window setup, under the plugin's root owner: the series outlive every view that reads them, so
 * switching tabs or remounting the agents view loses nothing. A new `Data` generation starts over, and the
 * subscription and the sampler are released with the owner.
 */
export function configureSpeeds(data: () => Data | undefined): void {
  let subscribed: Data | undefined
  createEffect(() => {
    const source = data()
    if (source === undefined) return
    if (subscribed !== source) {
      subscribed = source
      series = new Map()
      setVersion((value) => value + 1)
    }
    const on = source.on
    if (typeof on !== "function") return
    const off = on("session.usage.updated", (event) => {
      const output = event.data.tokens?.output ?? source.session.get(event.data.sessionID)?.tokens?.output
      record(event.data.sessionID, output, Date.now())
    })
    onCleanup(off)
  })

  // The once-a-second sampler keeps the series fresh while a session runs, whatever the event rate is.
  const sampler = setInterval(() => {
    const source = data()
    if (source === undefined) return
    const active = typeof source.session.active === "function" ? source.session.active() : []
    const at = Date.now()
    for (const sessionID of active) {
      const output = source.session.get(sessionID)?.tokens?.output
      if (output !== undefined) record(sessionID, output, at)
    }
  }, SAMPLE_MS)
  onCleanup(() => clearInterval(sampler))
}

/** The shared speeds: every view gets the same handle, so a remount reads the series already gathered. */
const speeds: Speeds = {
  speed: (sessionID) => {
    // Reading the version subscribes the caller to every new sample; the map itself stays plain.
    version()
    const samples = series.get(sessionID)
    return samples === undefined ? undefined : speedOf(samples, Date.now())
  },
}

/** The live speeds of this window, gathered once by `configureSpeeds`. */
export function useSpeeds(): Speeds {
  return speeds
}

/** The reading only while tokens are actually generated: a stopped session has nothing to show. */
export function movingSpeed(reading: SpeedReading | undefined): SpeedReading | undefined {
  return reading !== undefined && reading.tokensPerSecond > 0 ? reading : undefined
}

/** Forgets every series, so one test cannot read the samples of another. */
export function resetSpeedsForTests(): void {
  series = new Map()
  setVersion((value) => value + 1)
}
