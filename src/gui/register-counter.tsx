import type { MountedSession, SetupContext } from "@opencode/plugin/gui"
import { Slot, Style, TitlebarItem, usePlugin } from "@opencode/plugin/gui"
import type { Element } from "solid-js"
import { Show } from "solid-js"
import { SubagentBadge } from "./components/SubagentBadge"
import { projectCounts, readProjectCounts } from "./counts"
import type { definition } from "./definition"
import { projectSource } from "./project"
import { toggleWidget, widgetStore } from "./register-widget"

/** The running-subagent counter's layout beside a session header or in the panel's strip. */
const COUNTER_STYLE = `
.ow-subagent-summary {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  min-width: 0;
}

.ow-subagent-summary-label {
  font-size: 0.85em;
  opacity: 0.7;
  white-space: nowrap;
}
`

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
 * panel's tab strip, and a titlebar pill that toggles the floating widget. The pill shows while a session is open,
 * with the count even when it is zero.
 */
export function registerCounter(ctx: SetupContext<typeof definition>): void {
  ctx.add(Style, COUNTER_STYLE)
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
    return {
      id: "subagents",
      label: String(total),
      title: ctx.plural("subagents.running", total),
      // The host draws a fixed icon pill and reveals the label on hover only; without an icon it would draw a
      // download arrow, so the running count stays in the hover label and in the widget's tab badge.
      icon: "fork",
      pressed: widgetStore(ctx).value.open,
      run: () => toggleWidget(ctx),
    }
  })
}
