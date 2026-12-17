import type { MountedSession } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createMemo, Show } from "solid-js"
import { useAggregate } from "../aggregate"
import { plural, t } from "../copy"
import { useOptionalPanel } from "../panel/use-panel"
import { useNow } from "./clock"
import type { DurationLabels } from "./format"
import { formatDuration, formatTokens, formatUSD } from "./format"
import type { ShellActivity } from "./shells"
import type { Speeds } from "./speed"
import { EMPTY_TOKENS, totalTokens } from "./tokens"

/** The duration unit names of the plugin's interface language. */
export function durationLabels(): DurationLabels {
  return {
    d: t("duration.d"),
    h: t("duration.h"),
    m: t("duration.m"),
    s: t("duration.s"),
    separator: t("duration.separator"),
  }
}

/**
 * The work summary under the agents header: running agents and shells, the server-wide token usage and cost, and the
 * longest running command. The running commands themselves are listed per project in the agents view. It reads the
 * server's synced data, so it updates with it and polls nothing. Elapsed readouts tick once a second only while the
 * panel is visible and something runs, and `now` is read in the leaf spans, never in the aggregates above them.
 */
export function StatsStrip(props: { session: MountedSession; agents: number; speeds: Speeds }): JSX.Element {
  const ctx = usePlugin()
  const panel = useOptionalPanel()
  const aggregate = useAggregate()
  const visible = () => panel?.visible() ?? true
  const data = () => props.session.server.data
  const locale = () => ctx.locale.locale()

  // A hidden panel aggregates nothing: the strip reads the shared aggregate only while visible, and the consumer
  // memos recompute when it shows again.
  const tokenStats = createMemo(() =>
    visible() ? aggregate.tokens() : { tokens: EMPTY_TOKENS, cost: 0, sessions: 0 },
  )
  // The job store of an older server may be missing or throw; the strip then keeps its token half and says why.
  const shellState = createMemo((): { shells: ShellActivity[]; error: boolean } => {
    if (!visible()) return { shells: [], error: false }
    return { shells: aggregate.shells(), error: aggregate.shellsError() }
  })
  const shells = createMemo(() => shellState().shells)
  const running = createMemo(() => shells().length)
  const hasJobs = () => typeof data().job?.list === "function"
  // The generation speed of the sessions the server is running, summed; undefined while none has a reading.
  const speedTotal = createMemo((): number | undefined => {
    if (!visible()) return undefined
    const source = data()
    const active = typeof source.session.active === "function" ? source.session.active() : []
    let total = 0
    let seen = false
    for (const sessionID of active) {
      const reading = props.speeds.speed(sessionID)
      if (reading === undefined) continue
      total += reading.tokensPerSecond
      seen = true
    }
    return seen ? total : undefined
  })
  const speedText = (): string => {
    const value = speedTotal()
    return value === undefined ? "-" : formatTokens(value, locale())
  }
  // Under the agents view the strip shares its clock; elsewhere it keeps one of its own, ticking while shells run.
  const now = useNow(running, visible)

  // The aggregates hold start times only; the elapsed text is built where it renders, from the ticking clock.
  const longest = createMemo(() => {
    let started: number | undefined
    for (const shell of shells()) {
      if (shell.started === undefined) continue
      if (started === undefined || shell.started < started) started = shell.started
    }
    return started
  })

  const tokenTitle = (): string => {
    const tokens = tokenStats().tokens
    return [
      `${t("tokens.input")}: ${formatTokens(tokens.input, locale())}`,
      `${t("tokens.output")}: ${formatTokens(tokens.output, locale())}`,
      `${t("tokens.reasoning")}: ${formatTokens(tokens.reasoning, locale())}`,
      `${t("tokens.cacheRead")}: ${formatTokens(tokens.cache.read, locale())}`,
      `${t("tokens.cacheWrite")}: ${formatTokens(tokens.cache.write, locale())}`,
    ].join(" · ")
  }

  return (
    <div class="ow-stats">
      <span class="ow-stat" title={plural("subagents.running", props.agents)}>
        <span class="ow-stat-value">● {props.agents}</span>
        <span class="ow-stat-label">{t("panel.agents")}</span>
      </span>
      <Show when={hasJobs()}>
        <span class="ow-stat">
          <span class="ow-stat-value">▣ {running()}</span>
          <span class="ow-stat-label">{t("shells.label")}</span>
        </span>
      </Show>
      <span class="ow-stat" title={tokenTitle()}>
        <span class="ow-stat-value">⇅ {formatTokens(totalTokens(tokenStats().tokens), locale())}</span>
        <span class="ow-stat-label">{t("stats.tokens")}</span>
      </span>
      <span class="ow-stat">
        <span class="ow-stat-value">{formatUSD(tokenStats().cost, locale())}</span>
        <span class="ow-stat-label">{t("stats.cost")}</span>
      </span>
      <span class="ow-stat" title={t("stats.speedHint")}>
        <span class="ow-stat-value">⚡ {speedText()}</span>
        <Show when={speedTotal() !== undefined}>
          <span class="ow-stat-label">{t("stats.speed")}</span>
        </Show>
      </span>
      <Show when={longest()}>
        {(started) => (
          <span class="ow-stat">
            <span class="ow-stat-value">
              <span aria-hidden="true">⏱</span>
              <span class="ow-elapsed">{formatDuration(now() - started(), durationLabels())}</span>
            </span>
            <span class="ow-stat-label">{t("stats.longest")}</span>
          </span>
        )}
      </Show>
      <Show when={hasJobs() && props.session.pending && !shellState().error}>
        <span class="ow-stats-muted">{t("shells.loading")}</span>
      </Show>
      <Show when={shellState().error}>
        <span class="ow-stats-muted">{t("shells.error")}</span>
      </Show>
    </div>
  )
}
