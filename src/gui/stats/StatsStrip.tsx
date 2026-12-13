import type { Context, MountedSession } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createMemo, For, Show } from "solid-js"
import { useOptionalPanel } from "../panel/use-panel"
import { useNow } from "./clock"
import type { DurationLabels } from "./format"
import { formatDuration, formatTokens, formatUSD } from "./format"
import { readShellStats, readTokenStats } from "./read"
import type { ShellActivity } from "./shells"
import { EMPTY_TOKENS, totalTokens } from "./tokens"

/** How many running commands the strip lists before folding the rest into a count. */
const SHELL_ROWS = 5

/** The duration unit names of the interface language. */
export function durationLabels(ctx: Context): DurationLabels {
  return {
    d: ctx.t("duration.d"),
    h: ctx.t("duration.h"),
    m: ctx.t("duration.m"),
    s: ctx.t("duration.s"),
    separator: ctx.t("duration.separator"),
  }
}

/**
 * The work summary under the agents header: running agents and shells, the server-wide token usage and cost, the
 * longest running command, and the running commands themselves. It reads the server's synced data, so it updates
 * with it and polls nothing. Elapsed readouts tick once a second only while the panel is visible and something runs,
 * and `now` is read in the leaf spans, never in the aggregates above them.
 */
export function StatsStrip(props: { session: MountedSession; agents: number }): JSX.Element {
  const ctx = usePlugin()
  const panel = useOptionalPanel()
  const visible = () => panel?.visible() ?? true
  const data = () => props.session.server.data
  const locale = () => ctx.locale.locale()

  // A hidden panel aggregates nothing: the strip reads the server's stores only while visible, and the memos
  // recompute them when it shows again.
  const tokenStats = createMemo(() =>
    visible() ? readTokenStats(data()) : { tokens: EMPTY_TOKENS, cost: 0, sessions: 0 },
  )
  // The job store of an older server may be missing or throw; the strip then keeps its token half and says why.
  const shellState = createMemo((): { shells: ShellActivity[]; error: boolean } => {
    if (!visible()) return { shells: [], error: false }
    try {
      return { shells: readShellStats(data()), error: false }
    } catch {
      return { shells: [], error: true }
    }
  })
  const shells = createMemo(() => shellState().shells)
  const running = createMemo(() => shells().length)
  const hasJobs = () => typeof data().job?.list === "function"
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
      `${ctx.t("tokens.input")}: ${formatTokens(tokens.input, locale())}`,
      `${ctx.t("tokens.output")}: ${formatTokens(tokens.output, locale())}`,
      `${ctx.t("tokens.reasoning")}: ${formatTokens(tokens.reasoning, locale())}`,
      `${ctx.t("tokens.cacheRead")}: ${formatTokens(tokens.cache.read, locale())}`,
      `${ctx.t("tokens.cacheWrite")}: ${formatTokens(tokens.cache.write, locale())}`,
    ].join(" · ")
  }

  return (
    <div class="ow-stats">
      <span class="ow-stat" title={ctx.plural("subagents.running", props.agents)}>
        <span class="ow-stat-value">● {props.agents}</span>
        <span class="ow-stat-label">{ctx.t("panel.agents")}</span>
      </span>
      <Show when={hasJobs()}>
        <span class="ow-stat">
          <span class="ow-stat-value">▣ {running()}</span>
          <span class="ow-stat-label">{ctx.t("shells.label")}</span>
        </span>
      </Show>
      <span class="ow-stat" title={tokenTitle()}>
        <span class="ow-stat-value">⇅ {formatTokens(totalTokens(tokenStats().tokens), locale())}</span>
        <span class="ow-stat-label">{ctx.t("stats.tokens")}</span>
      </span>
      <span class="ow-stat">
        <span class="ow-stat-value">{formatUSD(tokenStats().cost, locale())}</span>
        <span class="ow-stat-label">{ctx.t("stats.cost")}</span>
      </span>
      <Show when={longest()}>
        {(started) => (
          <span class="ow-stat">
            <span class="ow-stat-value">
              <span aria-hidden="true">⏱</span>
              <span class="ow-elapsed">{formatDuration(now() - started(), durationLabels(ctx))}</span>
            </span>
            <span class="ow-stat-label">{ctx.t("stats.longest")}</span>
          </span>
        )}
      </Show>
      <Show when={hasJobs() && running() > 0}>
        <div style="display:flex;flex-direction:column;gap:0.1em;min-width:0;flex-basis:100%">
          <For each={shells().slice(0, SHELL_ROWS)}>
            {(shell) => (
              <div class="ow-work-row" title={[shell.command, shell.directory].filter(Boolean).join("\n")}>
                <span aria-hidden="true" style="opacity:0.6">
                  ▣
                </span>
                <span class="ow-work-command">{ctx.t("shells.row")}</span>
                <Show when={shell.started}>
                  {(started) => <span class="ow-elapsed">{formatDuration(now() - started(), durationLabels(ctx))}</span>}
                </Show>
              </div>
            )}
          </For>
          <Show when={running() > SHELL_ROWS}>
            <span class="ow-stats-muted">+{running() - SHELL_ROWS}</span>
          </Show>
        </div>
      </Show>
      <Show when={hasJobs() && props.session.pending && !shellState().error}>
        <span class="ow-stats-muted">{ctx.t("shells.loading")}</span>
      </Show>
      <Show when={shellState().error}>
        <span class="ow-stats-muted">{ctx.t("shells.error")}</span>
      </Show>
    </div>
  )
}
