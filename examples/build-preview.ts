/**
 * Builds examples/preview.html: a static UI preview of the OpenWibe widget on example data, styled with the
 * plugin's own CSS modules. There are no scripts, fonts or images: the page inlines the styles and opens as a
 * plain workspace file. Run with `bun examples/build-preview.ts`.
 */
import { writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { GRAPH_STYLE, LANE_WIDTH, ROW_HEIGHT } from "../src/gui/graph/graph-style"
import type { LaneSegment } from "../src/gui/graph/lanes"
import { LANE_COLORS, layoutLanes } from "../src/gui/graph/lanes"
import { TREE_STYLE } from "../src/gui/panel/tree-style"
import { STATS_STYLE } from "../src/gui/stats/style"
import { TAB_BADGE_STYLE } from "../src/gui/tab-style"
import { DOCK_INSET, STYLE } from "../src/gui/widget/style"

/** Escapes text for HTML text nodes and attribute values. */
function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

// ---------------------------------------------------------------------------------------------------------------
// Shared chrome, mirroring the inline styles of the real components.
// ---------------------------------------------------------------------------------------------------------------

const muted = "opacity:0.65"
const headerButton =
  "display:flex;align-items:center;gap:0.5em;min-width:0;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"
const agentRowStyle =
  "display:flex;align-items:baseline;gap:0.4em;min-width:0;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"
const badgeStyle =
  "display:inline-flex;align-items:center;gap:0.25em;padding:0 0.45em;border:1px solid currentColor;border-radius:999px;font-size:0.85em;line-height:1.6;opacity:0.85"
const iconButtonStyle =
  "border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;font-size:11px;line-height:1;padding:3px 5px;opacity:0.6;cursor:pointer"
const agentListStyle = "list-style:none;margin:0;padding:0 0 0 0.75em;display:flex;flex-direction:column;gap:0.1em"

/** The subagent count pill, as SubagentBadge draws it. */
function subagentBadge(count: number): string {
  return `<span class="ow-subagent-badge ow-subagent-badge-compact" style="${badgeStyle}"><span aria-hidden="true">●</span><span>${count}</span></span>`
}

/** A branch label with its ⎇ mark. */
function branchLabel(branch: string, size: string): string {
  return `<span style="${muted};font-size:${size};font-weight:400;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">⎇ ${branch}</span>`
}

type TabId = "agents" | "git" | "graph"

const widgetTabs: readonly { id: TabId; label: string }[] = [
  { id: "agents", label: "Агенты" },
  { id: "git", label: "Git" },
  { id: "graph", label: "Граф" },
]

/** The floating widget's card: its draggable header with the three tabs, and the active view's body. */
function widget(active: TabId, body: string): string {
  const tabs = widgetTabs
    .map((tab) => {
      const badge = tab.id === "agents" ? subagentBadge(3) : ""
      return `<button type="button" class="ow-widget-tab" data-active="${tab.id === active ? "true" : "false"}"><span class="ow-widget-tab-label">${tab.label}</span>${badge}</button>`
    })
    .join("")
  return `<div class="ow-widget" style="position:relative;max-height:none">
  <header class="ow-widget-head">
    <span class="ow-widget-title">OpenWibe</span>
    <div class="ow-widget-tabs">${tabs}</div>
    <span class="ow-widget-spacer"></span>
    <span class="ow-widget-actions">
      <button type="button" title="Свернуть виджет OpenWibe" style="${iconButtonStyle}">−</button>
      <button type="button" title="Закрыть виджет OpenWibe" style="${iconButtonStyle}">×</button>
    </span>
  </header>
  <div class="ow-widget-body">${body}</div>
  <div class="ow-widget-resize"></div>
</div>`
}

// ---------------------------------------------------------------------------------------------------------------
// Agents tab
// ---------------------------------------------------------------------------------------------------------------

interface AgentRow {
  agent: string
  description: string
  worktree: string
  directory: string
  elapsed: string
}

/** One running subagent row: agent, description, elapsed time and the worktree it runs in. */
function agentRow(agent: AgentRow): string {
  return `<li>
  <button type="button" title="${escapeHtml(agent.description)}" style="${agentRowStyle}">
    <span style="flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">${agent.agent}</span>
    <span style="${muted};flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${agent.description}</span>
    <span class="ow-elapsed">· ${agent.elapsed}</span>
    <span title="${escapeHtml(agent.directory)}" style="${muted};font-size:0.85em;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">· ${agent.worktree}</span>
  </button>
</li>`
}

/** A project's folding header: name, path, branch and agent count. */
function projectHeader(name: string, path: string, branch: string | undefined, count: number): string {
  return `<button type="button" title="${escapeHtml(path)}" style="${headerButton};font-weight:600">
    <span aria-hidden="true" style="${muted};font-size:0.85em">▾</span>
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${name}</span>
    <span title="${escapeHtml(path)}" style="${muted};font-size:0.85em;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(path)}</span>
    ${branch === undefined ? "" : branchLabel(branch, "0.85em")}
    <span style="margin-left:auto;flex:none">${subagentBadge(count)}</span>
  </button>`
}

/** A worktree's folding header: its label, branch and agent count. */
function worktreeHeader(name: string, branch: string, count: number): string {
  return `<button type="button" style="${headerButton};font-weight:600">
    <span aria-hidden="true" style="${muted};font-size:0.85em">▾</span>
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${name}</span>
    ${branchLabel(branch, "0.85em")}
    <span style="margin-left:auto;flex:none">${subagentBadge(count)}</span>
  </button>`
}

/** The project's running shells: a folding header with the count, then one elapsed row each. */
function shellsBlock(times: readonly string[]): string {
  const commands = ["bun run dev", "bun test --watch"]
  const rows = times
    .map(
      (elapsed, index) =>
        `<div class="ow-work-row" title="${commands[index % commands.length]}&#10;C:\\projs\\OpenWibe"><span aria-hidden="true" style="${muted}">▣</span><span class="ow-work-command">Оболочка</span><span class="ow-elapsed">${elapsed}</span></div>`,
    )
    .join("")
  return `<section style="display:flex;flex-direction:column;gap:0.2em">
    <button type="button" style="${headerButton};font-weight:600">
      <span aria-hidden="true" style="${muted};font-size:0.85em">▾</span>
      <span aria-hidden="true" style="${muted}">▣</span>
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Оболочки</span>
      <span style="${muted};margin-left:auto;flex:none">[● ${times.length}]</span>
    </button>
    <div style="display:flex;flex-direction:column;gap:0.1em;padding-left:0.75em">${rows}</div>
  </section>`
}

const statsStrip = `<div class="ow-stats">
  <span class="ow-stat" title="Субагентов работает: 3"><span class="ow-stat-value">● 3</span><span class="ow-stat-label">Агенты</span></span>
  <span class="ow-stat"><span class="ow-stat-value">▣ 2</span><span class="ow-stat-label">оболочки</span></span>
  <span class="ow-stat" title="вход: 9.8k · выход: 2.1k · рассуждения: 400 · чтение кэша: 0 · запись кэша: 0"><span class="ow-stat-value">⇅ 12.3k</span><span class="ow-stat-label">токены</span></span>
  <span class="ow-stat"><span class="ow-stat-value">$0.42</span><span class="ow-stat-label">стоимость</span></span>
  <span class="ow-stat"><span class="ow-stat-value"><span aria-hidden="true">⏱</span> <span class="ow-elapsed">4m 12s</span></span><span class="ow-stat-label">дольше всех</span></span>
</div>`

const exploreAgent: AgentRow = {
  agent: "explore",
  description: "Найти CSS-модули виджета",
  worktree: "OpenWibe",
  directory: "C:\\projs\\OpenWibe",
  elapsed: "1m 12s",
}
const implementerAgent: AgentRow = {
  agent: "implementer",
  description: "Собрать examples/preview.html",
  worktree: "wt-graph",
  directory: "C:\\projs\\OpenWibe\\wt-graph",
  elapsed: "2m 41s",
}
const verifierAgent: AgentRow = {
  agent: "verifier",
  description: "Проверить вёрстку превью",
  worktree: "PoTaskojo",
  directory: "C:\\projs\\PoTaskojo",
  elapsed: "0m 19s",
}

const agentsBody = `<div style="display:flex;flex-direction:column;gap:0.75em;padding:0.75em;font-size:0.9em">
  <header style="display:flex;align-items:baseline;gap:0.45em;flex-wrap:wrap">
    <span aria-hidden="true" style="font-size:1.1em">●</span>
    <span title="Субагентов работает: 3" style="font-size:1.7em;font-weight:700;line-height:1">3</span>
    <span style="${muted}">Агенты</span>
  </header>
  ${statsStrip}
  <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0.6em">
    <li>
      <section style="display:flex;flex-direction:column;gap:0.3em">
        ${projectHeader("OpenWibe", "C:\\projs\\OpenWibe", undefined, 2)}
        <div style="display:flex;flex-direction:column;gap:0.4em;padding-left:0.75em">
          <section style="display:flex;flex-direction:column;gap:0.2em">
            ${worktreeHeader("OpenWibe", "main", 1)}
            <ul style="${agentListStyle}">${agentRow(exploreAgent)}</ul>
          </section>
          <section style="display:flex;flex-direction:column;gap:0.2em">
            ${worktreeHeader("wt-graph", "feat/graph-lanes", 1)}
            <ul style="${agentListStyle}">${agentRow(implementerAgent)}</ul>
          </section>
        </div>
        ${shellsBlock(["12m 04s", "3m 51s"])}
      </section>
    </li>
    <li>
      <section style="display:flex;flex-direction:column;gap:0.3em">
        ${projectHeader("PoTaskojo", "C:\\projs\\PoTaskojo", "main", 1)}
        <ul style="${agentListStyle}">${agentRow(verifierAgent)}</ul>
      </section>
    </li>
  </ul>
</div>`

// ---------------------------------------------------------------------------------------------------------------
// Git tab
// ---------------------------------------------------------------------------------------------------------------

interface Change {
  letter: "A" | "M" | "D"
  additions: number
  deletions: number
}

interface TreeRow {
  guides: readonly boolean[]
  last: boolean
  kind: "file" | "directory"
  name: string
  expanded?: boolean
  active?: boolean
  change?: Change
  totals?: { additions: number; deletions: number }
}

/** The gutter of one row: ancestor guides and the row's own elbow, drawn as fixed-width cells. */
function treeGutter(guides: readonly boolean[], last: boolean): string {
  const cells = [...guides.map((continues) => (continues ? "line" : "blank")), last ? "last" : "branch"]
  const markup = cells.map((cell) => `<span class="ow-tree-cell ow-tree-cell-${cell}"></span>`).join("")
  return `<span class="ow-tree-gutter" aria-hidden="true">${markup}</span>`
}

/** One animated change counter: the placeholder holds the width, the layer draws the value. */
function delta(prefix: "+" | "−", value: number, className: string): string {
  if (value === 0) return ""
  const text = `${prefix}${value}`
  return `<span class="ow-delta ${className}"><span class="ow-delta-placeholder" aria-hidden="true">${text}</span><span class="ow-delta-layer">${text}</span></span>`
}

function changeColor(letter: Change["letter"]): string {
  if (letter === "A") return "#2e9e5b"
  if (letter === "D") return "#d05050"
  return "#c98a00"
}

/** One tree row: gutter, chevron, icon, name, and the change or directory totals column. */
function treeRow(row: TreeRow): string {
  const change = row.change
  const marker =
    change === undefined
      ? ""
      : `<span class="ow-tree-change-letter">${change.letter}</span>${delta("+", change.additions, "ow-tree-change-count ow-tree-change-add")}${delta("−", change.deletions, "ow-tree-change-count ow-tree-change-del")}`
  const totals =
    row.totals === undefined
      ? ""
      : `<span class="ow-tree-change-total">${delta("+", row.totals.additions, "ow-tree-change-count ow-tree-change-add")}${delta("−", row.totals.deletions, "ow-tree-change-count ow-tree-change-del")}</span>`
  const chevron = row.kind === "directory" ? (row.expanded === true ? "▾" : "▸") : ""
  const icon = row.kind === "directory" ? "▣" : "▢"
  const nameClass = row.kind === "directory" ? "ow-tree-name ow-tree-name-dir" : "ow-tree-name ow-tree-name-file"
  return `<button type="button" class="ow-tree-row"${row.active === true ? ' data-active="true"' : ""}${row.kind === "file" && change === undefined ? ' data-muted="true"' : ""}>
  ${treeGutter(row.guides, row.last)}
  <span class="ow-tree-chevron" aria-hidden="true">${chevron}</span>
  <span class="ow-tree-icon" aria-hidden="true">${icon}</span>
  <span class="${nameClass}">${row.name}</span>
  <span class="ow-tree-change" style="color:${change === undefined ? "inherit" : changeColor(change.letter)}">${marker}${totals}</span>
</button>`
}

const treeRows: readonly TreeRow[] = [
  {
    guides: [],
    last: false,
    kind: "directory",
    name: "src",
    expanded: true,
    totals: { additions: 12, deletions: 17 },
  },
  {
    guides: [true],
    last: false,
    kind: "directory",
    name: "gui",
    expanded: true,
    totals: { additions: 12, deletions: 17 },
  },
  {
    guides: [true, true],
    last: false,
    kind: "directory",
    name: "panel",
    expanded: true,
    totals: { additions: 9, deletions: 15 },
  },
  {
    guides: [true, true, true],
    last: false,
    kind: "file",
    name: "AgentsView.tsx",
    active: true,
    change: { letter: "M", additions: 6, deletions: 2 },
  },
  {
    guides: [true, true, true],
    last: false,
    kind: "file",
    name: "GitTree.tsx",
    change: { letter: "M", additions: 3, deletions: 1 },
  },
  {
    guides: [true, true, true],
    last: true,
    kind: "file",
    name: "old-style.ts",
    change: { letter: "D", additions: 0, deletions: 12 },
  },
  {
    guides: [true, true],
    last: true,
    kind: "directory",
    name: "widget",
    expanded: true,
    totals: { additions: 3, deletions: 2 },
  },
  {
    guides: [true, true, false],
    last: true,
    kind: "file",
    name: "WibeWidget.tsx",
    change: { letter: "M", additions: 3, deletions: 2 },
  },
  {
    guides: [],
    last: true,
    kind: "directory",
    name: "examples",
    expanded: true,
    totals: { additions: 30, deletions: 0 },
  },
  {
    guides: [false],
    last: false,
    kind: "file",
    name: "build-preview.ts",
    change: { letter: "A", additions: 21, deletions: 0 },
  },
  {
    guides: [false],
    last: true,
    kind: "file",
    name: "preview.html",
    change: { letter: "A", additions: 9, deletions: 0 },
  },
]

/** A worktree chip of the git header; the shown worktree is filled. */
function worktreeChip(label: string, directory: string, active: boolean): string {
  return `<button type="button" title="${escapeHtml(directory)}" style="max-width:100%;padding:0.1em 0.5em;border:1px solid rgba(127,127,127,0.4);border-radius:999px;font:inherit;font-size:0.85em;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit;background:${active ? "rgba(127,127,127,0.22)" : "transparent"}">${label}</button>`
}

type DiffLineKind = "add" | "delete" | "hunk" | "meta" | "context"

/** The selected file's patch, as the diff footer lists it. */
const patch: readonly (readonly [DiffLineKind, string])[] = [
  ["meta", "--- a/src/gui/panel/AgentsView.tsx"],
  ["meta", "+++ b/src/gui/panel/AgentsView.tsx"],
  ["hunk", "@@ -86,12 +86,16 @@ export function AgentsView(props: { session: MountedSession }): JSX.Element {"],
  ["context", "   const panel = useOptionalPanel()"],
  ["context", "   // Outside a panel, such as in the floating widget, the view is shown whenever it renders."],
  ["context", "   const visible = () => panel?.visible() ?? true"],
  ["delete", "-  // One clock for the whole view: every elapsed readout under it ticks from this single timer."],
  ["context", "   const clock = createClockHub(visible)"],
  ["context", "   const data = () => props.session.server.data"],
  ["delete", "-  const global = createMemo(() => readGlobalCounts(data()))"],
  ["add", "+  // A hidden panel aggregates nothing: the counts are read only while visible."],
  ["add", "+  const global = createMemo(() => (visible() ? readGlobalCounts(data()) : emptyGlobalCounts()))"],
  ["add", "+  const total = createMemo(() => global().total)"],
  ["context", "   const activities = createMemo(() =>"],
  ["context", "     [...global().byProject.values()].flatMap((counts) => [...counts.byWorktree.values()].flat()),"],
  ["context", "   )"],
  ["add", "+  // The rows are rebuilt on every job event; key the render by project id."],
  ["add", "+  const projectIDs = createMemo(() => rows().map((row) => row.id))"],
  ["add", "+  const rowOf = createMemo(() => new Map(rows().map((row) => [row.id, row])))"],
]

const diffFooter = `<footer class="ow-diff-foot">
  <div class="ow-diff-head">
    <span class="ow-diff-path" title="src/gui/panel/AgentsView.tsx">src/gui/panel/AgentsView.tsx</span>
    <span class="ow-diff-chip" data-status="modified"><span>M</span><span>+6</span><span>−2</span></span>
    <button type="button" title="Закрыть дифф" style="${iconButtonStyle}">×</button>
  </div>
  <pre class="ow-diff">${patch.map(([kind, text]) => `<span class="ow-diff-line ow-diff-${kind}">${escapeHtml(text)}</span>`).join("")}</pre>
</footer>`

const gitBody = `<div style="display:flex;flex-direction:column;height:100%;min-height:0;font-size:0.9em">
  <header style="display:flex;flex-direction:column;gap:0.4em;padding:0.75em 0.75em 0.35em">
    <div style="display:flex;align-items:center;gap:0.5em">
      ${branchLabel("main", "0.85em")}
      <span style="margin-left:auto"><button type="button" title="Обновить" style="${iconButtonStyle}">⟳</button></span>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:0.25em">
      ${worktreeChip("OpenWibe", "C:\\projs\\OpenWibe", true)}
      ${worktreeChip("wt-graph", "C:\\projs\\OpenWibe\\wt-graph", false)}
    </div>
    <div style="display:flex;align-items:center;gap:0.6em;font-size:0.85em">
      <span style="color:#2e9e5b">2 A</span>
      <span style="color:#c98a00">3 M</span>
      <span style="color:#d05050">1 D</span>
      <span style="${muted}">+42 −17</span>
    </div>
  </header>
  <div style="flex:1;min-height:0;overflow:auto;padding:0 0.75em 0.75em">
    <div class="ow-tree">
      ${treeRows.map(treeRow).join("\n")}
    </div>
  </div>
  ${diffFooter}
</div>`

// ---------------------------------------------------------------------------------------------------------------
// Graph tab
// ---------------------------------------------------------------------------------------------------------------

type RefKind = "head" | "branch" | "remote" | "tag" | "other"

interface PreviewCommit {
  hash: string
  parents: readonly string[]
  author: string
  subject: string
  when: string
  refs: readonly { name: string; kind: RefKind }[]
}

const commits: readonly PreviewCommit[] = [
  {
    hash: "c9a1d02",
    parents: ["b7c4e11", "e4b7c55"],
    author: "Анна",
    subject: "Merge branch 'wt-graph'",
    when: "18 минут назад",
    refs: [
      { name: "HEAD", kind: "head" },
      { name: "main", kind: "branch" },
    ],
  },
  {
    hash: "b7c4e11",
    parents: ["a1f9b30"],
    author: "Михаил",
    subject: "Дерево изменений с gutter-направляющими",
    when: "1 час назад",
    refs: [{ name: "origin/main", kind: "remote" }],
  },
  {
    hash: "a1f9b30",
    parents: ["8d2c6aa"],
    author: "Анна",
    subject: "Анимация счётчиков изменений",
    when: "2 часа назад",
    refs: [],
  },
  {
    hash: "8d2c6aa",
    parents: ["f2e0b44"],
    author: "Дана",
    subject: "Дифф выбранного файла в виджете",
    when: "4 часа назад",
    refs: [],
  },
  {
    hash: "e4b7c55",
    parents: ["3a8d1f7"],
    author: "Михаил",
    subject: "Лейны графа коммитов",
    when: "5 часов назад",
    refs: [{ name: "wt-graph", kind: "branch" }],
  },
  {
    hash: "3a8d1f7",
    parents: ["f2e0b44"],
    author: "Дана",
    subject: "Разбор worktree в чипы Git-вкладки",
    when: "7 часов назад",
    refs: [],
  },
  {
    hash: "f2e0b44",
    parents: ["6c5a9e0"],
    author: "Анна",
    subject: "Статистика сессии в шапке агентов",
    when: "вчера",
    refs: [{ name: "v0.1.0", kind: "tag" }],
  },
  {
    hash: "6c5a9e0",
    parents: ["1ab0c93"],
    author: "Михаил",
    subject: "Плагин OpenWibe: точка входа",
    when: "2 дня назад",
    refs: [],
  },
  {
    hash: "1ab0c93",
    parents: [],
    author: "Анна",
    subject: "Первый коммит",
    when: "3 дня назад",
    refs: [],
  },
]

const HALF = ROW_HEIGHT / 2

/** The horizontal center of a lane. */
function laneX(lane: number): number {
  return lane * LANE_WIDTH + LANE_WIDTH / 2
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

function laneColor(lane: number): string {
  return LANE_COLORS[lane % LANE_COLORS.length]
}

const graph = layoutLanes(commits.map((commit) => ({ hash: commit.hash, parents: commit.parents })))
const graphWidth = graph.maxLanes * LANE_WIDTH

/** One commit's row: its lane lines and dot, refs, subject, author, relative time and short hash. */
function graphRow(commit: PreviewCommit, row: (typeof graph.rows)[number]): string {
  const segments = row.segments
    .map(
      (segment) =>
        `<path d="${segmentPath(segment)}" fill="none" stroke="${laneColor(segmentLane(segment))}" stroke-width="1.5" stroke-linecap="round"></path>`,
    )
    .join("")
  const refs =
    commit.refs.length === 0
      ? ""
      : `<span class="ow-graph-refs">${commit.refs.map((ref) => `<span class="ow-graph-ref" data-kind="${ref.kind}" title="${escapeHtml(ref.name)}">${escapeHtml(ref.name)}</span>`).join("")}</span>`
  return `<div class="ow-graph-row">
  <div class="ow-graph-lanes">
    <svg width="${graphWidth}" height="${ROW_HEIGHT}" viewBox="0 0 ${graphWidth} ${ROW_HEIGHT}" aria-hidden="true">${segments}<circle cx="${laneX(row.lane)}" cy="${HALF}" r="3.5" fill="${laneColor(row.color)}" stroke="rgba(127,127,127,0.55)" stroke-width="1"></circle></svg>
  </div>
  <div class="ow-graph-info">
    ${refs}
    <span class="ow-graph-subject" title="${escapeHtml(commit.subject)}">${escapeHtml(commit.subject)}</span>
    <span class="ow-graph-meta"><span class="ow-graph-author">${commit.author}</span><span> · ${commit.when} · </span><span class="ow-graph-hash">${commit.hash.slice(0, 7)}</span></span>
  </div>
</div>`
}

const graphBody = `<div class="ow-graph">
  <header class="ow-graph-head">
    <div class="ow-graph-switch">
      <button type="button" data-active="true">Все ветки</button>
      <button type="button" data-active="false">Текущая ветка</button>
    </div>
    <span class="ow-graph-count">${commits.length}</span>
  </header>
  <div class="ow-graph-list">
    ${graph.rows.map((row, index) => graphRow(commits[index], row)).join("\n")}
    <button type="button" class="ow-graph-more">Загрузить ещё</button>
  </div>
</div>`

// ---------------------------------------------------------------------------------------------------------------
// Titlebar mock
// ---------------------------------------------------------------------------------------------------------------

/** A native tab slot with its project name and the injected subagent count badge. */
function tabSlot(title: string, count: number, active: boolean): string {
  const badge = count > 0 ? `<span class="ow-tab-badge" aria-hidden="true">${count}</span>` : ""
  return `<span data-titlebar-tab-slot data-tab-key="${escapeHtml(title)}" style="position:relative;display:inline-flex;align-items:center;gap:6px;padding:5px 22px 5px 10px;border-radius:7px;background:${active ? "rgba(127,127,127,0.22)" : "transparent"};font-size:12px;line-height:1.4;white-space:nowrap;cursor:default"><span data-titlebar-tab-title>${escapeHtml(title)}</span>${badge}</span>`
}

const topbarCard = `<div class="ow-widget" style="position:relative;max-height:none">
  <header class="ow-widget-head">
    <span class="ow-widget-title">Верхняя панель</span>
  </header>
  <div class="ow-widget-body" style="gap:0.75em;padding:0.75em">
    <div style="display:flex;align-items:center;gap:4px;padding:5px;border-radius:9px;background:rgba(127,127,127,0.1);border:1px solid rgba(127,127,127,0.18);overflow:auto">
      ${tabSlot("OpenWibe", 3, true)}
      ${tabSlot("Omnistash", 1, false)}
      ${tabSlot("PoTaskojo", 2, false)}
    </div>
    <p style="margin:0;font-size:0.85em;${muted}">Счётчик субагентов рисуется в угол вкладки классом <code style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace">ow-tab-badge</code> и скрывается при наведении, уступая место кнопке закрытия.</p>
  </div>
</div>`

// ---------------------------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------------------------

const html = `<!doctype html>
<!-- Generated by examples/build-preview.ts: edit the script, not this file. -->
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>OpenWibe · превью интерфейса</title>
    <style>
      html,
      body {
        margin: 0;
      }

      body {
        min-height: 100vh;
        color-scheme: dark;
        background: #1b1b1e;
        color: #e6e6e8;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
      }

      ${STYLE}
      ${STATS_STYLE}
      ${TREE_STYLE}
      ${GRAPH_STYLE}
      ${TAB_BADGE_STYLE}
    </style>
  </head>
  <body>
    <div style="max-width:1700px;margin:0 auto;padding:${DOCK_INSET * 2}px">
      <header style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:0 0 24px">
        <h1 style="margin:0;font-size:20px;font-weight:650;letter-spacing:0.2px">OpenWibe · превью интерфейса</h1>
        <span style="opacity:0.6;font-size:13px">примерные данные · тёмная тема · статический HTML</span>
      </header>
      <main style="display:grid;grid-template-columns:repeat(auto-fit,380px);justify-content:center;align-items:start;gap:28px">
        ${widget("agents", agentsBody)}
        ${widget("git", gitBody)}
        ${widget("graph", graphBody)}
        ${topbarCard}
      </main>
      <footer style="margin:24px 0 0;font-size:12px;opacity:0.5">Статическое превью: без скриптов, внешних шрифтов и картинок.</footer>
    </div>
  </body>
</html>
`

const target = join(dirname(fileURLToPath(import.meta.url)), "preview.html")
await writeFile(target, html, "utf8")
console.log(`examples/preview.html written (${html.length} chars)`)
