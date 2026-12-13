import type { Context, MountedSession, PanelTab } from "@opencode/plugin/gui"
import { Command, MenuItem, Panel, Style } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createSignal, Match, Show, Switch } from "solid-js"
import { t } from "./copy"
import { readProjectCounts } from "./counts"
import { GRAPH_STYLE } from "./graph/graph-style"
import { GraphView } from "./graph/GraphView"
import { AgentsTabLabel, AgentsView } from "./panel/AgentsView"
import { GitView } from "./panel/GitView"
import { projectSource } from "./panel/rows"
import { TREE_STYLE } from "./panel/tree-style"
import { RoadmapView } from "./roadmap/RoadmapView"
import { ROADMAP_STYLE } from "./roadmap/style"
import { STATS_STYLE } from "./stats/style"

const PANEL = "wibe"
const AGENTS = "agents"
const GIT = "git"
const GRAPH = "graph"
const ROADMAP = "roadmap"

/** Opens one of the panel's tabs in the routed session, when there is one. */
function openPanel(ctx: Context, tab: string): void {
  const session = ctx.sessions.current()
  if (session !== undefined) ctx.layout.open(`${ctx.id}:${tab}`, session)
}

/**
 * The narrow-screen view of the panel: one view for the whole panel, with a small switcher between the agents, git,
 * graph and roadmap tabs. The host passes a tab with the panel's id here, so the views are chosen locally.
 */
function MobilePanel(props: { session: MountedSession }): JSX.Element {
  const [tab, setTab] = createSignal(AGENTS)
  const chip = (id: string): string =>
    `padding:0.15em 0.6em;border:1px solid ${
      tab() === id ? "currentColor" : "rgba(127,127,127,0.4)"
    };border-radius:999px;background:${
      tab() === id ? "rgba(127,127,127,0.2)" : "transparent"
    };color:inherit;font:inherit;font-size:0.85em;cursor:pointer`
  return (
    <div style="display:flex;flex-direction:column;height:100%;min-height:0">
      <div style="display:flex;flex-wrap:wrap;gap:0.25em;min-width:0;padding:0.5em 0.75em 0">
        <button type="button" onClick={() => setTab(AGENTS)} style={chip(AGENTS)}>
          {t("panel.agents")}
        </button>
        <button type="button" onClick={() => setTab(GIT)} style={chip(GIT)}>
          {t("panel.git")}
        </button>
        <button type="button" onClick={() => setTab(GRAPH)} style={chip(GRAPH)}>
          {t("panel.graph")}
        </button>
        <button type="button" onClick={() => setTab(ROADMAP)} style={chip(ROADMAP)}>
          {t("panel.roadmap")}
        </button>
      </div>
      <div style="flex:1;min-height:0;display:flex;flex-direction:column">
        <Switch>
          <Match when={tab() === GIT}>
            <GitView session={props.session} />
          </Match>
          <Match when={tab() === GRAPH}>
            <GraphView session={props.session} />
          </Match>
          <Match when={tab() === ROADMAP}>
            <RoadmapView session={props.session} />
          </Match>
          <Match when={tab() === AGENTS}>
            <AgentsView session={props.session} />
          </Match>
        </Switch>
      </div>
    </div>
  )
}

/**
 * Registers the OpenWibe panel with its agents, git, graph and roadmap tabs, the launchers of the + menu, and the
 * palette command that opens the agents tab. Tab objects are created once and returned unchanged, as the host
 * requires.
 */
export function registerPanel(ctx: Context): void {
  ctx.add(Style, TREE_STYLE)
  ctx.add(Style, GRAPH_STYLE)
  ctx.add(Style, ROADMAP_STYLE)
  ctx.add(Style, STATS_STYLE)
  const tabs: Record<string, PanelTab> = {
    [AGENTS]: {
      id: AGENTS,
      get title() {
        return t("panel.agents")
      },
      label: (state) => <AgentsTabLabel session={state.session} />,
      closable: "hover",
    },
    [GIT]: {
      id: GIT,
      get title() {
        return t("panel.git")
      },
      label: () => <span>{t("panel.git")}</span>,
      closable: "hover",
    },
    [GRAPH]: {
      id: GRAPH,
      get title() {
        return t("panel.graph")
      },
      label: () => <span>{t("panel.graph")}</span>,
      closable: "hover",
    },
    [ROADMAP]: {
      id: ROADMAP,
      get title() {
        return t("panel.roadmap")
      },
      label: () => <span>{t("panel.roadmap")}</span>,
      closable: "hover",
    },
  }

  ctx.add(Panel, {
    id: PANEL,
    region: "side",
    width: 380,
    mobile: {
      get title() {
        return t("panel.title")
      },
      order: 0,
      kind: "tab",
      icon: "fork",
    },
    list: (input) => input.open.map((id) => tabs[id]).filter((tab) => tab !== undefined),
    render: (props) => (
      <Switch>
        <Match when={props.tab.id === PANEL}>
          <Show when={props.session} keyed>
            {(session) => <MobilePanel session={session} />}
          </Show>
        </Match>
        <Match when={props.tab.id === AGENTS}>
          <Show when={props.session} keyed>
            {(session) => <AgentsView session={session} />}
          </Show>
        </Match>
        <Match when={props.tab.id === GIT}>
          <Show when={props.session} keyed>
            {(session) => <GitView session={session} />}
          </Show>
        </Match>
        <Match when={props.tab.id === GRAPH}>
          <Show when={props.session} keyed>
            {(session) => <GraphView session={session} />}
          </Show>
        </Match>
        <Match when={props.tab.id === ROADMAP}>
          <Show when={props.session} keyed>
            {(session) => <RoadmapView session={session} />}
          </Show>
        </Match>
      </Switch>
    ),
  })

  ctx.add(MenuItem, (): MenuItem | undefined => {
    const session = ctx.sessions.current()
    if (session === undefined) return undefined
    const total = readProjectCounts(session.server.data, projectSource(session)).total
    return {
      menu: "session.panel",
      id: AGENTS,
      title: t("panel.agents"),
      icon: "fork",
      description: total > 0 ? String(total) : undefined,
      opened: ctx.layout.state(`${ctx.id}:${AGENTS}`, session) !== "closed",
      run: () => openPanel(ctx, AGENTS),
    }
  })

  ctx.add(MenuItem, (): MenuItem | undefined => {
    const session = ctx.sessions.current()
    if (session === undefined) return undefined
    return {
      menu: "session.panel",
      id: GIT,
      title: t("panel.git"),
      icon: "branch",
      opened: ctx.layout.state(`${ctx.id}:${GIT}`, session) !== "closed",
      run: () => openPanel(ctx, GIT),
    }
  })

  ctx.add(MenuItem, (): MenuItem | undefined => {
    const session = ctx.sessions.current()
    if (session === undefined) return undefined
    return {
      menu: "session.panel",
      id: GRAPH,
      title: t("panel.graph"),
      icon: "branch-out",
      opened: ctx.layout.state(`${ctx.id}:${GRAPH}`, session) !== "closed",
      run: () => openPanel(ctx, GRAPH),
    }
  })

  ctx.add(MenuItem, (): MenuItem | undefined => {
    const session = ctx.sessions.current()
    if (session === undefined) return undefined
    return {
      menu: "session.panel",
      id: ROADMAP,
      title: t("panel.roadmap"),
      icon: "checklist",
      opened: ctx.layout.state(`${ctx.id}:${ROADMAP}`, session) !== "closed",
      run: () => openPanel(ctx, ROADMAP),
    }
  })

  ctx.add(Command, () => ({
    id: "open-panel",
    title: t("command.openPanel"),
    run: () => openPanel(ctx, AGENTS),
  }))
}
