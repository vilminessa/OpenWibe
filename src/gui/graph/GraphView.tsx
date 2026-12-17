import type { MountedSession } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, For, Index, on, onCleanup, Show } from "solid-js"
import { t } from "../copy"
import { errorMessage } from "../panel/rows"
import { useOptionalPanel } from "../panel/use-panel"
import type { GraphCommit, GraphRef } from "./contract"
import { GitLog } from "./contract"
import { LANE_WIDTH, ROW_HEIGHT } from "./graph-style"
import type { LaneRow, LaneSegment } from "./lanes"
import { LANE_COLORS, layoutLanes } from "./lanes"

/** Commits per page. */
const LIMIT = 100

/** How often relative times are recomputed while the tab is visible. */
const CLOCK_MS = 60_000

const HALF = ROW_HEIGHT / 2

/** The horizontal center of a lane. */
function laneX(lane: number): number {
  return lane * LANE_WIDTH + LANE_WIDTH / 2
}

/** The color of a lane, wrapping around the palette. */
function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length]
}

/** The lane a segment is drawn for, which picks its color: a curve keeps the color of the line it leaves. */
function segmentLane(segment: LaneSegment): number {
  if (segment.kind === "pass" || segment.kind === "in" || segment.kind === "out") return segment.lane
  return segment.from
}

/** One segment as an SVG path inside one row's box. */
function segmentPath(segment: LaneSegment): string {
  if (segment.kind === "pass") {
    const x = laneX(segment.lane)
    return `M ${x} 0 L ${x} ${ROW_HEIGHT}`
  }
  if (segment.kind === "in") {
    const x = laneX(segment.lane)
    return `M ${x} 0 L ${x} ${HALF}`
  }
  if (segment.kind === "out") {
    const x = laneX(segment.lane)
    return `M ${x} ${HALF} L ${x} ${ROW_HEIGHT}`
  }
  const from = laneX(segment.from)
  const to = laneX(segment.to)
  if (segment.kind === "merge") {
    const control = ROW_HEIGHT / 4
    return `M ${from} 0 C ${from} ${control}, ${to} ${control}, ${to} ${HALF}`
  }
  const control = (ROW_HEIGHT * 3) / 4
  return `M ${from} ${HALF} C ${from} ${control}, ${to} ${control}, ${to} ${ROW_HEIGHT}`
}

const RELATIVE_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
]

/** One formatter per locale: rows share it instead of building one each. */
const RELATIVE_FORMATS = new Map<string, Intl.RelativeTimeFormat>()

function relativeFormat(locale: string): Intl.RelativeTimeFormat {
  const cached = RELATIVE_FORMATS.get(locale)
  if (cached !== undefined) return cached
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  RELATIVE_FORMATS.set(locale, format)
  return format
}

/** A commit time as "3 days ago", in the interface language. */
function relativeTime(seconds: number, now: number, locale: string): string {
  const delta = seconds - Math.floor(now / 1000)
  const format = relativeFormat(locale)
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(delta) >= size || unit === "second") return format.format(Math.round(delta / size), unit)
  }
  return ""
}

/**
 * A short age for the freshness line in the interface language's duration units: the largest unit only, like
 * `3m` or `2h`.
 */
function shortAge(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const [value, unit] =
    total >= 86_400
      ? [Math.floor(total / 86_400), t("duration.d")]
      : total >= 3_600
        ? [Math.floor(total / 3_600), t("duration.h")]
        : total >= 60
          ? [Math.floor(total / 60), t("duration.m")]
          : [total, t("duration.s")]
  return `${value}${t("duration.separator")}${unit}`
}

/** A branch ref's divergence from its upstream as text, empty when it has none or is level. */
function trackText(ref: GraphRef): string {
  const parts: string[] = []
  if ((ref.ahead ?? 0) > 0) parts.push(t("graph.ahead", { count: ref.ahead ?? 0 }))
  if ((ref.behind ?? 0) > 0) parts.push(t("graph.behind", { count: ref.behind ?? 0 }))
  return parts.join(", ")
}

/**
 * One commit's push state as a shape, not a color: a filled dot when a remote has it, a ring when only local
 * commits are. The svg is decorative; the state is also sr-only text and the title.
 */
function PushMark(props: { pushed: boolean; color: string }): JSX.Element {
  const label = (): string => (props.pushed ? t("graph.legend.pushed") : t("graph.notPushed"))
  return (
    <span class="ow-graph-push" data-pushed={props.pushed ? "true" : "false"} title={label()}>
      <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true">
        <circle
          cx="4.5"
          cy="4.5"
          r="3.25"
          fill={props.pushed ? props.color : "none"}
          stroke={props.color}
          stroke-width="1.5"
        />
      </svg>
      <span class="ow-graph-sr">{label()}</span>
    </span>
  )
}

/** One commit's row: its lane lines and dot, push marker, refs, subject, author, relative time and short hash. */
function GraphRow(props: {
  commit: GraphCommit
  row: LaneRow
  width: number
  locale: string
  now: number
  localOnly: boolean
}): JSX.Element {
  // The push state the row shows: what the page knows, or local by the filter's own guarantee (everything the
  // local-only view lists is unpushed). An unknown state, like a cut remote listing, stays unmarked outside it.
  const pushed = (): boolean | undefined => props.commit.pushed ?? (props.localOnly ? false : undefined)
  return (
    <div class="ow-graph-row">
      <div class="ow-graph-lanes">
        <svg
          width={props.width}
          height={ROW_HEIGHT}
          viewBox={`0 0 ${props.width} ${ROW_HEIGHT}`}
          aria-hidden="true"
        >
          <For each={props.row.segments}>
            {(segment) => (
              <path
                d={segmentPath(segment)}
                fill="none"
                stroke={laneColor(segmentLane(segment))}
                stroke-width="1.5"
                stroke-linecap="round"
              />
            )}
          </For>
          <circle
            cx={laneX(props.row.lane)}
            cy={HALF}
            r="3.5"
            fill={laneColor(props.row.color)}
            stroke="rgba(127,127,127,0.55)"
            stroke-width="1"
          />
        </svg>
      </div>
      <div class="ow-graph-info">
        <Show when={pushed() !== undefined}>
          <PushMark pushed={pushed() === true} color={laneColor(props.row.color)} />
        </Show>
        <Show when={props.commit.refs.length > 0}>
          <span class="ow-graph-refs">
            <For each={props.commit.refs}>
              {(ref) => (
                <span
                  class="ow-graph-ref"
                  data-kind={ref.kind}
                  title={trackText(ref) === "" ? ref.name : `${ref.name} · ${trackText(ref)}`}
                >
                  {ref.name}
                  <Show when={(ref.ahead ?? 0) > 0 || (ref.behind ?? 0) > 0}>
                    <span class="ow-graph-track" aria-hidden="true">
                      <Show when={(ref.ahead ?? 0) > 0}>
                        <span>↑{ref.ahead ?? 0}</span>
                      </Show>
                      <Show when={(ref.behind ?? 0) > 0}>
                        <span>↓{ref.behind ?? 0}</span>
                      </Show>
                    </span>
                    <span class="ow-graph-sr">{trackText(ref)}</span>
                  </Show>
                </span>
              )}
            </For>
          </span>
        </Show>
        <span class="ow-graph-subject" title={props.commit.subject}>
          {props.commit.subject}
        </span>
        <span class="ow-graph-meta">
          <span class="ow-graph-author">{props.commit.author}</span>
          <span class="ow-graph-time"> · {relativeTime(props.commit.time, props.now, props.locale)} · </span>
          <span class="ow-graph-hash">{props.commit.hash.slice(0, 7)}</span>
        </span>
      </div>
    </div>
  )
}

/**
 * A later copy of an already-shown commit: fills the push state and ref divergence the first copy did not know,
 * and keeps everything else from the first one.
 */
function mergeCommit(shown: GraphCommit, later: GraphCommit): GraphCommit {
  let changed = false
  const refs = shown.refs.map((ref) => {
    if (ref.ahead !== undefined && ref.behind !== undefined) return ref
    const copy = later.refs.find((other) => other.kind === ref.kind && other.name === ref.name)
    if (copy === undefined) return ref
    const ahead = ref.ahead ?? copy.ahead
    const behind = ref.behind ?? copy.behind
    if (ahead === ref.ahead && behind === ref.behind) return ref
    changed = true
    return {
      ...ref,
      ...(ahead === undefined ? {} : { ahead }),
      ...(behind === undefined ? {} : { behind }),
    }
  })
  const pushed = shown.pushed ?? later.pushed
  if (!changed && pushed === shown.pushed) return shown
  return { ...shown, ...(pushed === undefined ? {} : { pushed }), refs }
}

/**
 * The graph tab: the repository's commit history as a lane graph, either every branch or the current one, read
 * from git through the main process and loaded a page at a time. It loads when visible and follows the session's
 * directory; the floating widget shows it whenever it renders.
 *
 * The push view rides on the same pages: the remotes git knows, which one is selected, when they were last
 * fetched, and which commits they already have. Chips scope the history to one remote or keep only commits no
 * remote has; fetching reloads the first page, since a fetch changes push state everywhere.
 */
export function GraphView(props: { session: MountedSession }): JSX.Element {
  const ctx = usePlugin()
  const git = ctx.main(GitLog)
  const panel = useOptionalPanel()
  const visible = () => panel?.visible() ?? true
  // The session's own checkout: a worktree session reads its worktree's history, and git accepts a subdirectory.
  const directory = () =>
    props.session.directory !== "" ? props.session.directory : (props.session.project?.worktree ?? "")
  const [all, setAll] = createSignal(true)
  // The push view the request asks for: one remote or all of them, and only commits no remote has.
  const [remote, setRemote] = createSignal<string>()
  const [localOnly, setLocalOnly] = createSignal(false)
  const [commits, setCommits] = createSignal<GraphCommit[]>([])
  const [hasMore, setHasMore] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [fetchError, setFetchError] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)
  const [loaded, setLoaded] = createSignal(false)
  const [now, setNow] = createSignal(Date.now())
  // The push view as the last page reported it.
  const [remotes, setRemotes] = createSignal<readonly string[]>([])
  const [fetchedAt, setFetchedAt] = createSignal<number>()
  const [hasRemotes, setHasRemotes] = createSignal<boolean>()
  const graph = createMemo(() => layoutLanes(commits()))
  const width = createMemo(() => graph().maxLanes * LANE_WIDTH)
  // The chosen remote, as long as the repository still knows it; it mirrors the page's selectedRemote.
  const activeRemote = createMemo(() => {
    const name = remote()
    return name !== undefined && remotes().includes(name) ? name : undefined
  })
  // How long ago the remotes were fetched, in the tab's ticking clock.
  const freshness = createMemo(() => {
    const at = fetchedAt()
    return at === undefined ? undefined : shortAge(now() - at)
  })
  // Commits on this page no remote has, shown as a suffix of the count.
  const localCount = createMemo(() => commits().filter((commit) => commit.pushed === false).length)
  // The marker legend is only worth its line when the page shows both states.
  const legend = createMemo(() => {
    const states = new Set(commits().map((commit) => commit.pushed))
    return states.has(true) && states.has(false)
  })
  let generation = 0
  let controller: AbortController | undefined
  // Raw commits git returned so far, the offset of the next page. It counts commits dropped as duplicates too, so
  // a changing repository does not make the next request overlap the previous one.
  let fetched = 0
  // The repository the push view's state belongs to: another directory must never show this one's remotes or time.
  let loadedDirectory: string | undefined

  // Relative times tick while the tab is visible, and the clock stops with it.
  createEffect(
    on(visible, (shown) => {
      if (!shown) return
      setNow(Date.now())
      const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
      onCleanup(() => clearInterval(timer))
    }),
  )

  /**
   * Loads one page: the first one (resetting the list) or the next one after the fetched commits. A refresh asks
   * git to fetch the remotes first, which is why it always reloads the first page.
   */
  const load = (reset: boolean, refresh = false): void => {
    const target = directory()
    if (target === "" || !visible()) return
    const current = ++generation
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    setLoading(true)
    if (reset) {
      // A new repository or branch: the old page belongs to another history and must never mix with the new one.
      fetched = 0
      setCommits([])
      setHasMore(false)
      setError(undefined)
      setFetchError(undefined)
      setLoaded(false)
    }
    void git
      .log(
        {
          directory: target,
          all: all(),
          limit: LIMIT,
          skip: reset ? 0 : fetched,
          ...(remote() === undefined ? {} : { remote: remote() }),
          ...(localOnly() ? { localOnly: true } : {}),
          ...(refresh ? { refresh: true } : {}),
        },
        { signal },
      )
      .then((page) => {
        if (current !== generation) return
        // The push view describes the repository, not one page: it is kept even when the history read failed.
        setRemotes(page.remotes ?? [])
        // A failed fetch reports no time: the last successful one stays on the freshness line, the error apart.
        if (page.fetchedAt !== undefined) {
          setFetchedAt(page.fetchedAt)
          // A fresh fetch is the newest thing the clock knows: tick it now so the freshness line does not lag.
          setNow(Date.now())
        }
        setHasRemotes(page.hasRemotes ?? (page.remotes === undefined ? undefined : page.remotes.length > 0))
        if (page.fetchError !== undefined) setFetchError(page.fetchError)
        if (page.error !== undefined) {
          // The loaded page stays; "Load more" remains available and repeats the request.
          setError(page.error)
          return
        }
        setError(undefined)
        fetched += page.commits.length
        setCommits((previous) => {
          if (reset) return [...page.commits]
          // The repository moves between pages, so --skip can return commits already shown; keep the first copy,
          // but take what a later copy knows and the first did not (push state, ref divergence).
          const at = new Map(previous.map((commit, index) => [commit.hash, index]))
          const merged = [...previous]
          for (const commit of page.commits) {
            const index = at.get(commit.hash)
            if (index === undefined) {
              at.set(commit.hash, merged.length)
              merged.push(commit)
            } else {
              merged[index] = mergeCommit(merged[index], commit)
            }
          }
          return merged
        })
        setHasMore(page.hasMore)
        setLoaded(true)
      })
      .catch((cause: unknown) => {
        if (current !== generation) return
        // The loaded page stays; "Load more" remains available and repeats the request.
        setError(errorMessage(cause))
      })
      .finally(() => {
        if (current === generation) setLoading(false)
      })
  }

  // The first page follows the tab's visibility, the repository, the branch switch and the push view; each
  // change starts over.
  createEffect(
    on(
      () => [visible(), directory(), all(), remote(), localOnly()] as const,
      ([shown]) => {
        if (!shown) {
          // Hidden: a late page would only fill a view nobody reads; drop it and its git process.
          generation++
          controller?.abort()
          controller = undefined
          setLoading(false)
          return
        }
        const target = directory()
        if (target !== loadedDirectory) {
          // Another repository: its remotes, fetch time and error are unknown until its first page arrives.
          loadedDirectory = target
          setRemotes([])
          setFetchedAt(undefined)
          setHasRemotes(undefined)
          setFetchError(undefined)
          // The chosen remote belonged to the old repository: drop it, and this effect reruns for the new one.
          if (remote() !== undefined) {
            generation++
            controller?.abort()
            setRemote(undefined)
            return
          }
        }
        load(true)
      },
    ),
  )

  // A remote the repository no longer lists cannot stay chosen: the chips and the request would disagree.
  createEffect(() => {
    const name = remote()
    if (name !== undefined && !remotes().includes(name)) setRemote(undefined)
  })

  onCleanup(() => {
    generation++
    controller?.abort()
  })

  const choose = (next: boolean): void => {
    if (all() !== next) setAll(next)
  }

  /** Selects one remote, or all of them with undefined; the pending request and its page start over. */
  const chooseRemote = (next: string | undefined): void => {
    if (remote() !== next) setRemote(next)
  }

  /** Fetches the remotes and reloads the first page: push state and freshness change for every commit. */
  const refresh = (): void => {
    if (loading()) return
    load(true, true)
  }

  return (
    <div class="ow-graph">
      <header class="ow-graph-head">
        <div class="ow-graph-bar">
          <div class="ow-graph-switch">
            <button
              type="button"
              data-active={all() ? "true" : "false"}
              aria-pressed={all()}
              onClick={() => choose(true)}
            >
              {t("graph.all")}
            </button>
            <button
              type="button"
              data-active={!all() ? "true" : "false"}
              aria-pressed={!all()}
              onClick={() => choose(false)}
            >
              {t("graph.current")}
            </button>
          </div>
          <span class="ow-graph-count">
            {commits().length}
            <Show when={localCount() > 0}>
              <span class="ow-graph-count-local" title={t("graph.notPushed")}>
                {" "}
                {t("graph.localCount", { count: localCount() })}
              </span>
            </Show>
          </span>
          <Show when={loading()}>
            <span class="ow-graph-state">{t("graph.loading")}</span>
          </Show>
        </div>
        <Show when={hasRemotes() === false}>
          <div class="ow-graph-chips">
            <span class="ow-graph-chip ow-graph-chip-note">{t("graph.noRemote")}</span>
          </div>
        </Show>
        <Show when={hasRemotes() === true}>
          <div class="ow-graph-chips">
            <Show when={remotes().length > 1}>
              <button
                type="button"
                class="ow-graph-chip"
                data-active={activeRemote() === undefined ? "true" : "false"}
                aria-pressed={activeRemote() === undefined}
                onClick={() => chooseRemote(undefined)}
              >
                {t("graph.allRemotes")}
              </button>
              <For each={remotes()}>
                {(name) => (
                  <button
                    type="button"
                    class="ow-graph-chip"
                    data-active={activeRemote() === name ? "true" : "false"}
                    aria-pressed={activeRemote() === name}
                    title={name}
                    onClick={() => chooseRemote(name)}
                  >
                    {name}
                  </button>
                )}
              </For>
            </Show>
            <button
              type="button"
              class="ow-graph-chip"
              data-active={localOnly() ? "true" : "false"}
              aria-pressed={localOnly()}
              onClick={() => setLocalOnly(!localOnly())}
            >
              {t("graph.localOnly")}
            </button>
          </div>
          <div class="ow-graph-freshness">
            <span class="ow-graph-freshness-text">
              {activeRemote() ?? t("graph.allRemotes")}
              <Show when={freshness()}>
                {(age) => <span> · {t("graph.fetched", { when: age() })}</span>}
              </Show>
            </span>
            <button type="button" class="ow-graph-fetch" onClick={refresh} disabled={loading()}>
              {t("graph.fetch")}
            </button>
            <Show when={legend()}>
              <span class="ow-graph-legend">
                <span class="ow-graph-legend-symbol" aria-hidden="true">
                  ●
                </span>
                {t("graph.legend.pushed")}
                <span class="ow-graph-legend-symbol" aria-hidden="true">
                  ○
                </span>
                {t("graph.legend.local")}
              </span>
            </Show>
          </div>
        </Show>
        <Show when={fetchError()}>
          {(message) => (
            <p class="ow-graph-fetch-error">
              <span aria-hidden="true" style="display:inline-flex;flex:none">
                <ctx.ui.Icon name="circle-exclamation" size="small" />
              </span>
              <span class="ow-graph-state-text" title={message()}>
                {t("graph.fetchFailed")}: {message()}
              </span>
              <button type="button" onClick={refresh} disabled={loading()}>
                {t("panel.retry")}
              </button>
            </p>
          )}
        </Show>
      </header>
      <div class="ow-graph-list">
        <Show when={error()}>
          {(message) => (
            <p class="ow-graph-state ow-graph-state-error">
              <span aria-hidden="true" style="display:inline-flex;flex:none">
                <ctx.ui.Icon name="circle-exclamation" size="small" />
              </span>
              <span class="ow-graph-state-text">
                {t("graph.error")}: {message()}
              </span>
            </p>
          )}
        </Show>
        <Show when={error() === undefined && loaded() && !loading() && commits().length === 0}>
          <p class="ow-graph-state">{t("graph.empty")}</p>
        </Show>
        <Index each={graph().rows}>
          {(row, index) => (
            <GraphRow
              commit={commits()[index]}
              row={row()}
              width={width()}
              locale={ctx.locale.locale()}
              now={now()}
              localOnly={localOnly()}
            />
          )}
        </Index>
        <Show when={hasMore() && !loading()}>
          <button type="button" class="ow-graph-more" onClick={() => load(false)}>
            {t("graph.loadMore")}
          </button>
        </Show>
      </div>
    </div>
  )
}
