import type { Context, MountedSession } from "@opencode/plugin/gui"
import { Slot, TitlebarItem, usePlugin } from "@opencode/plugin/gui"
import type { Element } from "solid-js"
import { Show } from "solid-js"
import { SubagentBadge } from "./components/SubagentBadge"
import { projectCounts, readProjectCounts } from "./counts"
import { projectSource } from "./project"

/**
 * The running-subagent counter beside a session header or at the end of the side panel's strip. It reads the
 * session from props where it renders, so a routed session switch updates it without a remount.
 */
function SessionSubagentBadge(props: { session: MountedSession; compact?: boolean }): Element {
  const ctx = usePlugin()
  const counts = projectCounts(() => props.session.server.data, () => projectSource(props.session))
  return (
    <Show when={counts().total > 0}>
      <span class="ow-subagent-summary" title={ctx.plural("subagents.running", counts().total)}>
        <SubagentBadge count={counts().total} compact={props.compact} />
        <Show when={props.compact !== true}>
          <span class="ow-subagent-summary-label">{ctx.t("panel.agents")}</span>
        </Show>
      </span>
    </Show>
  )
}

/**
 * Registers the running-subagent counter where a session shows it: the timeline title row, the end of the side
 * panel's tab strip, and a titlebar pill that opens the agents panel. Nothing is registered while no subagent runs.
 */
export function registerCounter(ctx: Context): void {
  ctx.add(Slot, {
    at: "session.header",
    render: (input) => <SessionSubagentBadge session={input.session} compact={input.compact} />,
  })
  ctx.add(Slot, {
    at: "session.panel.end",
    render: (input) => <SessionSubagentBadge session={input.session} compact />,
  })
  ctx.add(TitlebarItem, (): TitlebarItem | undefined => {
    const session = ctx.sessions.current()
    if (session === undefined) return undefined
    const total = readProjectCounts(session.server.data, projectSource(session)).total
    if (total <= 0) return undefined
    return {
      id: "subagents",
      label: String(total),
      title: ctx.plural("subagents.running", total),
      icon: "fork",
      run: () => {
        const current = ctx.sessions.current()
        if (current !== undefined) ctx.layout.open(`${ctx.id}:agents`, current)
      },
    }
  })
}
