import type { Context, MountedSession } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, For, Show } from "solid-js"
import { SubagentBadge } from "../components/SubagentBadge"
import { OUTSIDE_WORKTREE, projectCounts, readProjectCounts } from "../counts"
import type { SubagentActivity } from "../subagents"
import { normalizePath } from "../worktrees"
import { activityLabel, errorMessage, groupActivities, projectSource, sortActivities, worktreeLabel } from "./rows"
import { createSyncRetries } from "./sync-retry"
import { useOptionalPanel } from "./use-panel"
import { useWorktrees } from "./use-worktrees"

const muted = "opacity:0.65"

/**
 * The trigger of the agents tab: its title and the project's running-subagent badge. It reads the routed session
 * where it renders, so a session switch updates the count without a remount.
 */
export function AgentsTabLabel(props: { ctx: Context; session: MountedSession }): JSX.Element {
  return (
    <Show when={props.session} keyed>
      {(session) => {
        const counts = () => readProjectCounts(session.server.data, projectSource(session))
        return (
          <span style="display:inline-flex;align-items:center;gap:0.35em">
            <span>{props.ctx.t("panel.agents")}</span>
            <SubagentBadge count={counts().total} compact />
          </span>
        )
      }}
    </Show>
  )
}

function openActivity(ctx: Context, session: MountedSession, activity: SubagentActivity): void {
  ctx.tabs.open({ server: session.server.id, id: activity.sessionID }, { focus: true })
}

/**
 * The agents tab: every worktree of the project with its branch, running subagents and their activities. Activities
 * outside every worktree get a row of their own. A click opens the subagent's session.
 */
export function AgentsView(props: { session: MountedSession }): JSX.Element {
  const ctx = usePlugin()
  const panel = useOptionalPanel()
  const source = useWorktrees(ctx, props.session)
  const worktrees = source.worktrees
  const counts = projectCounts(() => props.session.server.data, () => projectSource(props.session))
  const total = createMemo(() => counts().total)
  const activities = createMemo(() => [...counts().byWorktree.values()].flat())
  const groups = createMemo(() => groupActivities(activities(), worktrees()))
  const outside = createMemo(() => groups().get(OUTSIDE_WORKTREE) ?? [])
  const root = () => props.session.project?.worktree ?? props.session.directory
  const requested = new Set<string>()
  const retries = createSyncRetries()

  // A subagent's child session may not be in the store yet, so its activity has no directory and falls outside every
  // worktree. Ask the Data API for each such session once; a failure forgets it, so the next data event retries, and
  // a client without the sync API is left alone. No polling: the store's own updates re-run this.
  const synced = new Set<string>()
  createEffect(() => {
    const session = props.session.server.data.session
    const sync = session.sync
    if (typeof sync !== "function") return
    for (const activity of activities()) {
      if (activity.directory !== undefined || synced.has(activity.sessionID)) continue
      synced.add(activity.sessionID)
      void sync.call(session, activity.sessionID).catch(() => {
        synced.delete(activity.sessionID)
      })
    }
  })

  // The branch of each worktree is read from synced VCS data; ask for it once per worktree while the tab is shown.
  createKeyed(
    () => ((panel?.visible() ?? true) ? { directories: worktrees(), retry: retries.retry() } : undefined),
    (sync) => {
      // A worktree that left the list no longer needs its budget; the listed ones keep their counts.
      retries.reset(sync.directories.map(normalizePath))
      for (const directory of sync.directories) {
        const key = normalizePath(directory)
        if (requested.has(key)) continue
        requested.add(key)
        void props.session.server.data.location.vcs.sync({ directory }).then(
          () => retries.succeeded(key),
          () => {
            requested.delete(key)
            // Bumping the retry counter re-runs this key a bounded number of times.
            retries.failed(key)
          },
        )
      }
    },
    {
      equals: (previous, next) =>
        previous.retry === next.retry &&
        previous.directories.length === next.directories.length &&
        previous.directories.every((directory, index) => directory === next.directories[index]),
    },
  )

  return (
    <div style="display:flex;flex-direction:column;gap:0.75em;padding:0.75em;font-size:0.9em">
      <Show when={total() > 0 || source.loading()}>
        <header style="display:flex;align-items:center;gap:0.5em">
          <Show when={total() > 0}>
            <span title={ctx.plural("subagents.running", total())}>
              <SubagentBadge count={total()} />
            </span>
          </Show>
          <Show when={source.loading()}>
            <span style={muted}>{ctx.t("panel.loading")}</span>
          </Show>
        </header>
      </Show>

      <Show when={source.error()}>
        {(error) => (
          <p style="margin:0;color:#c98a00">
            {ctx.t("panel.worktreesError")}: {errorMessage(error())}
          </p>
        )}
      </Show>

      <Show
        when={worktrees().length > 0}
        fallback={<p style={`margin:0;${muted}`}>{ctx.t("panel.noWorktrees")}</p>}
      >
        <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0.6em">
          <For each={worktrees()}>
            {(directory) => (
              <li>
                <WorktreeSection
                  session={props.session}
                  directory={directory}
                  root={root()}
                  activities={groups().get(directory) ?? []}
                />
              </li>
            )}
          </For>
        </ul>
      </Show>

      <Show when={activities().length === 0}>
        <p style={`margin:0;${muted}`}>{ctx.t("noAgents")}</p>
      </Show>

      <Show when={outside().length > 0}>
        <section style="display:flex;flex-direction:column;gap:0.2em">
          <div style="display:flex;align-items:center;gap:0.5em;font-weight:600">
            <span>{ctx.t("panel.outside")}</span>
            <SubagentBadge count={outside().length} compact />
          </div>
          <ActivityList session={props.session} root={root()} activities={outside()} />
        </section>
      </Show>
    </div>
  )
}

function WorktreeSection(props: {
  session: MountedSession
  directory: string
  root: string
  activities: readonly SubagentActivity[]
}): JSX.Element {
  const branch = () => props.session.server.data.location.vcs.info({ directory: props.directory })?.branch.current
  return (
    <section style="display:flex;flex-direction:column;gap:0.2em">
      <div style="display:flex;align-items:center;gap:0.5em;min-width:0">
        <span
          title={props.directory}
          style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
        >
          {worktreeLabel(props.root, props.directory)}
        </span>
        <Show when={branch()}>
          {(name) => <span style={`${muted};font-size:0.85em;white-space:nowrap`}>⎇ {name()}</span>}
        </Show>
        <span style="margin-left:auto">
          <SubagentBadge count={props.activities.length} compact />
        </span>
      </div>
      <Show when={props.activities.length > 0}>
        <ActivityList session={props.session} root={props.root} activities={props.activities} />
      </Show>
    </section>
  )
}

function ActivityList(props: {
  session: MountedSession
  root: string
  activities: readonly SubagentActivity[]
}): JSX.Element {
  const ctx = usePlugin()
  return (
    <ul style="list-style:none;margin:0;padding:0 0 0 0.75em;display:flex;flex-direction:column;gap:0.1em">
      <For each={sortActivities(props.activities)}>
        {(activity) => (
          <li>
            <button
              type="button"
              onClick={() => openActivity(ctx, props.session, activity)}
              title={activity.description ?? activity.agent ?? activity.sessionID}
              style="display:flex;align-items:baseline;gap:0.4em;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"
            >
              <span style="font-weight:600;white-space:nowrap">{activity.agent ?? activity.jobID}</span>
              <Show when={activity.description}>
                <span style={`${muted};overflow:hidden;text-overflow:ellipsis;white-space:nowrap`}>
                  {activity.description}
                </span>
              </Show>
              <Show when={activityLabel(props.root, activity)}>
                {(label) => (
                  <span
                    title={activity.directory}
                    style={`${muted};font-size:0.85em;white-space:nowrap;flex-shrink:0`}
                  >
                    · {label()}
                  </span>
                )}
              </Show>
            </button>
          </li>
        )}
      </For>
    </ul>
  )
}
