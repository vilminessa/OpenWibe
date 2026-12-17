import type { MountedSession } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { Accessor, JSX } from "solid-js"
import { createMemo, createSignal, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import type { AgentNode, AgentRow, AgentStatus } from "../agents/tree"
import { visibleRows } from "../agents/tree"
import { Leader } from "../components/Leader"
import { SubagentBadge } from "../components/SubagentBadge"
import { plural, t } from "../copy"
import { useNow } from "../stats/clock"
import { formatDuration, formatTokens } from "../stats/format"
import type { Speeds } from "../stats/speed"
import { movingSpeed } from "../stats/speed"
import { durationLabels } from "../stats/StatsStrip"
import type { TreeCell } from "./rows"
import { treeCells } from "./rows"

const muted = "color:var(--v2-text-text-muted, currentColor)"
const rowButton =
  "box-sizing:border-box;display:flex;align-items:baseline;gap:0.35em;min-width:0;flex:1 1 auto;padding:0.15em 0.3em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"
const chevronButton =
  "box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;flex:none;align-self:center;width:1.1em;padding:0;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;opacity:0.65"
const ellipsis = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"

/** The glyph of each status, as the tree draws it. */
const GLYPHS: Record<AgentStatus, string> = {
  running: "●",
  idle: "○",
  done: "✓",
  error: "✕",
  cancelled: "–",
}

/** The color of each status' glyph. */
const STATUS_STYLE: Record<AgentStatus, string> = {
  running: "color:var(--v2-state-fg-success, #2e9e5b)",
  idle: "opacity:0.55",
  done: "color:var(--v2-state-fg-success, #2e9e5b)",
  error: "color:var(--v2-state-fg-danger, #d05050)",
  cancelled: "opacity:0.55",
}

/** Whether a node's subtree holds a session. */
function inside(node: AgentNode, id: string | undefined): boolean {
  if (id === undefined) return false
  if (node.key === id) return true
  return node.children.some((child) => inside(child, id))
}

/** One gutter cell: a continuing ancestor line, a gap, or the row's elbow. */
function Guide(props: { cell: TreeCell }): JSX.Element {
  const line = () => props.cell === "line" || props.cell === "branch" || props.cell === "last"
  const elbow = () => props.cell === "branch" || props.cell === "last"
  return (
    <span style="position:relative;flex:none;align-self:stretch;width:15px">
      <Show when={line()}>
        <span
          style={`position:absolute;left:7px;top:0;${props.cell === "last" ? "bottom:50%" : "bottom:0"};border-left:1px solid rgba(127,127,127,0.32)`}
        />
      </Show>
      <Show when={elbow()}>
        <span style="position:absolute;left:7px;top:50%;width:8px;border-bottom:1px solid rgba(127,127,127,0.32)" />
      </Show>
    </span>
  )
}

/**
 * One group's agent forest: primary sessions with their subagents, as indented rows. Running work shows by default;
 * idle roots fold into a history line the user can open. A collapsed node keeps its children hidden, except on the
 * path of the current session, which is always opened and raised first. The view holds no metrics of its own: the
 * elapsed time ticks from the shared clock and the speed is read per row, so a token update does not rebuild the tree.
 */
export function AgentTree(props: {
  session: MountedSession
  speeds: Speeds
  roots: readonly AgentNode[]
  current?: string
}): JSX.Element {
  const [collapsed, setCollapsed] = createStore<Record<string, boolean>>({})
  const [showAll, setShowAll] = createSignal(false)
  const current = () => props.current
  const runningRoots = createMemo(() =>
    props.roots.filter((root) => root.runningTotal > 0 || inside(root, current())),
  )
  const historyRoots = createMemo(() =>
    props.roots.filter((root) => root.runningTotal === 0 && !inside(root, current())),
  )
  // The running filter hides idle branches; opening the history drops it so every saved agent shows.
  const shownRoots = createMemo(() => (showAll() ? props.roots : runningRoots()))
  const rows = createMemo(() =>
    visibleRows(shownRoots(), {
      collapsed: (key) => collapsed[key] === true,
      running: !showAll(),
      current: current(),
      maxDepth: 6,
    }),
  )
  // The clock ticks while any shown branch runs; a hidden panel or an idle tree holds no timer.
  const running = createMemo(() => shownRoots().reduce((sum, root) => sum + root.runningTotal, 0))
  const now = useNow(running)
  // The rows are rebuilt with every tree update. Key the render by node key and read the row inside the child, so
  // For moves existing DOM instead of recreating it (which would drop clicks and focus).
  const keys = createMemo(() => rows().map((row) => row.node.key))
  const rowOf = createMemo(() => new Map(rows().map((row) => [row.node.key, row])))
  const toggle = (key: string): void => setCollapsed(key, (value) => !value)
  return (
    <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0.05em;min-width:0">
      <For each={keys()}>
        {(key) => (
          <Show when={rowOf().get(key)}>
            {(row) => (
              <AgentTreeRow
                session={props.session}
                speeds={props.speeds}
                row={row()}
                now={now}
                collapsed={collapsed[key] === true}
                onToggle={() => toggle(key)}
                current={current()}
              />
            )}
          </Show>
        )}
      </For>
      <Show when={historyRoots().length > 0}>
        <li style="list-style:none">
          <button
            type="button"
            onClick={() => setShowAll((value) => !value)}
            style="box-sizing:border-box;display:flex;align-items:center;gap:0.4em;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;font-size:0.85em;text-align:left;cursor:pointer;opacity:0.75"
          >
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
              {t("agents.history")} · {historyRoots().length}
            </span>
            <span style={`${muted};margin-left:auto;flex:none`}>
              {showAll() ? t("agents.hideAll") : t("agents.showAll")}
            </span>
          </button>
        </li>
      </Show>
    </ul>
  )
}

/** One row of the tree: its gutter, a folding chevron, and the agent's status, name, elapsed time and speed. */
function AgentTreeRow(props: {
  session: MountedSession
  speeds: Speeds
  row: AgentRow
  now: Accessor<number>
  collapsed: boolean
  onToggle: () => void
  current?: string
}): JSX.Element {
  const ctx = usePlugin()
  const locale = () => ctx.locale.locale()
  const node = () => props.row.node
  // The current session's path is opened whatever the user folded, as visibleRows keeps it.
  const forced = () => node().key === props.current || inside(node(), props.current)
  const open = () => node().children.length > 0 && !(props.collapsed && !forced())
  const folded = () => node().children.length > 0 && props.collapsed && !forced()
  const name = () => node().agent ?? node().sessionID
  const detail = () => node().title ?? node().description
  const speed = createMemo(() => movingSpeed(props.speeds.speed(node().sessionID)))
  // A running agent counts up from the shared clock; a finished one shows how long it ran instead of growing forever.
  const elapsed = (): number | undefined => {
    const value = node()
    if (value.started === undefined) return undefined
    if (value.status === "running") return Math.max(0, props.now() - value.started)
    if (value.completed === undefined) return undefined
    return Math.max(0, value.completed - value.started)
  }
  const foldedTitle = (): string => {
    const value = node()
    const parts = [plural("agents.subagents", value.runningTotal)]
    if (value.subagents > 0) parts.push(t("agents.nested", { count: value.subagents }))
    return parts.join(" · ")
  }
  const openSession = (): void => {
    ctx.tabs.open({ server: props.session.server.id, id: node().sessionID }, { focus: true })
  }
  return (
    <li style="list-style:none;min-width:0">
      <div
        class="ow-tree-row"
        style="display:flex;align-items:stretch;gap:0.1em;min-width:0;min-height:1.6em;border-radius:4px"
      >
        <For each={treeCells(props.row.guides, props.row.last)}>{(cell) => <Guide cell={cell} />}</For>
        <Show when={node().children.length > 0} fallback={<span style="flex:none;width:1.1em" />}>
          <button
            type="button"
            onClick={props.onToggle}
            aria-expanded={open()}
            title={t("agents.nested", { count: node().subagents })}
            style={chevronButton}
          >
            <ctx.ui.Icon name={open() ? "chevron-down" : "chevron-right"} size="small" />
          </button>
        </Show>
        <button
          type="button"
          onClick={openSession}
          title={[name(), detail()].filter(Boolean).join("\n")}
          style={rowButton}
        >
          <span aria-hidden="true" style={`flex:none;${STATUS_STYLE[node().status]}`}>
            {GLYPHS[node().status]}
          </span>
          <span
            style={`${ellipsis};flex:0 1 auto;font-weight:${node().kind === "primary" ? 700 : 600}`}
          >
            {name()}
          </span>
          <Show when={node().missing}>
            <span title={t("agents.missing")} style={`${muted};flex:none`}>
              ?
            </span>
          </Show>
          <Show when={detail()}>
            {(text) => <span style={`${muted};${ellipsis};flex:0 1 auto`}>{text()}</span>}
          </Show>
          <Show when={elapsed() !== undefined || speed() !== undefined}>
            <Leader />
          </Show>
          <Show when={elapsed()}>
            {(milliseconds) => (
              <span
                class="ow-elapsed"
                style="flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;opacity:0.7;font-size:0.9em"
              >
                · {formatDuration(milliseconds(), durationLabels())}
              </span>
            )}
          </Show>
          <Show when={speed()}>
            {(reading) => (
              <span
                class="ow-metric"
                title={t("stats.speedHint")}
                style="flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:0.85em;font-weight:400"
              >
                ⚡ {formatTokens(reading().tokensPerSecond, locale())}
              </span>
            )}
          </Show>
          <Show when={folded()}>
            <span
              title={foldedTitle()}
              style="flex:none;display:inline-flex;align-items:center;gap:0.25em;margin-left:auto"
            >
              <Show when={node().runningTotal > 0}>
                <SubagentBadge count={node().runningTotal} compact />
              </Show>
              <Show when={node().runningTotal === 0 && node().subagents > 0}>
                <span style={`${muted};font-size:0.8em`}>
                  {t("agents.nested", { count: node().subagents })}
                </span>
              </Show>
            </span>
          </Show>
        </button>
      </div>
    </li>
  )
}
