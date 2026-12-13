import type { MountedSession } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, For, Index, on, onCleanup, Show } from "solid-js"
import { errorMessage } from "../panel/rows"
import { useOptionalPanel } from "../panel/use-panel"
import type { GraphCommit } from "./contract"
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

/** One commit's row: its lane lines and dot, refs, subject, author, relative time and short hash. */
function GraphRow(props: {
  commit: GraphCommit
  row: LaneRow
  width: number
  locale: string
  now: number
}): JSX.Element {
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
        <Show when={props.commit.refs.length > 0}>
          <span class="ow-graph-refs">
            <For each={props.commit.refs}>
              {(ref) => (
                <span class="ow-graph-ref" data-kind={ref.kind} title={ref.name}>
                  {ref.name}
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
          <span> · {relativeTime(props.commit.time, props.now, props.locale)} · </span>
          <span class="ow-graph-hash">{props.commit.hash.slice(0, 7)}</span>
        </span>
      </div>
    </div>
  )
}

/**
 * The graph tab: the repository's commit history as a lane graph, either every branch or the current one, read
 * from git through the main process and loaded a page at a time. It loads when visible and follows the session's
 * directory; the floating widget shows it whenever it renders.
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
  const [commits, setCommits] = createSignal<GraphCommit[]>([])
  const [hasMore, setHasMore] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)
  const [loaded, setLoaded] = createSignal(false)
  const [now, setNow] = createSignal(Date.now())
  const graph = createMemo(() => layoutLanes(commits()))
  const width = createMemo(() => graph().maxLanes * LANE_WIDTH)
  let generation = 0
  let controller: AbortController | undefined
  // Raw commits git returned so far, the offset of the next page. It counts commits dropped as duplicates too, so
  // a changing repository does not make the next request overlap the previous one.
  let fetched = 0

  // Relative times tick while the tab is visible, and the clock stops with it.
  createEffect(
    on(visible, (shown) => {
      if (!shown) return
      setNow(Date.now())
      const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
      onCleanup(() => clearInterval(timer))
    }),
  )

  /** Loads one page: the first one (resetting the list) or the next one after the fetched commits. */
  const load = (reset: boolean): void => {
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
      setLoaded(false)
    }
    void git
      .log(
        { directory: target, all: all(), limit: LIMIT, skip: reset ? 0 : fetched },
        { signal },
      )
      .then((page) => {
        if (current !== generation) return
        if (page.error !== undefined) {
          // The loaded page stays; "Load more" remains available and repeats the request.
          setError(page.error)
          return
        }
        setError(undefined)
        fetched += page.commits.length
        setCommits((previous) => {
          if (reset) return [...page.commits]
          // The repository moves between pages, so --skip can return commits already shown; keep the first copy.
          const seen = new Set(previous.map((commit) => commit.hash))
          return [...previous, ...page.commits.filter((commit) => !seen.has(commit.hash))]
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

  // The first page follows the tab's visibility, the repository and the branch switch; a switch starts over.
  createEffect(
    on(
      () => [visible(), directory(), all()] as const,
      ([shown]) => {
        if (shown) {
          load(true)
          return
        }
        // Hidden: a late page would only fill a view nobody reads; drop it and its git process.
        generation++
        controller?.abort()
        controller = undefined
        setLoading(false)
      },
    ),
  )

  onCleanup(() => {
    generation++
    controller?.abort()
  })

  const choose = (next: boolean): void => {
    if (all() !== next) setAll(next)
  }

  return (
    <div class="ow-graph">
      <header class="ow-graph-head">
        <span class="ow-graph-title">{ctx.t("panel.graph")}</span>
        <div class="ow-graph-switch">
          <button type="button" data-active={all() ? "true" : "false"} onClick={() => choose(true)}>
            {ctx.t("graph.all")}
          </button>
          <button type="button" data-active={!all() ? "true" : "false"} onClick={() => choose(false)}>
            {ctx.t("graph.current")}
          </button>
        </div>
        <span class="ow-graph-count">{commits().length}</span>
        <Show when={loading()}>
          <span class="ow-graph-state">{ctx.t("graph.loading")}</span>
        </Show>
      </header>
      <div class="ow-graph-list">
        <Show when={error()}>
          {(message) => (
            <p class="ow-graph-state ow-graph-state-error">
              {ctx.t("graph.error")}: {message()}
            </p>
          )}
        </Show>
        <Show when={error() === undefined && loaded() && !loading() && commits().length === 0}>
          <p class="ow-graph-state">{ctx.t("graph.empty")}</p>
        </Show>
        <Index each={graph().rows}>
          {(row, index) => (
            <GraphRow
              commit={commits()[index]}
              row={row()}
              width={width()}
              locale={ctx.locale.locale()}
              now={now()}
            />
          )}
        </Index>
        <Show when={hasMore() && !loading()}>
          <button type="button" class="ow-graph-more" onClick={() => load(false)}>
            {ctx.t("graph.loadMore")}
          </button>
        </Show>
      </div>
    </div>
  )
}
