import type { Context, MountedSession } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useAggregate } from "../aggregate"
import { SubagentBadge } from "../components/SubagentBadge"
import { Leader } from "../components/Leader"
import { hideZeros, shown } from "../components/zero-setting"
import { plural, t } from "../copy"
import type { CountsProject, ProjectCounts } from "../counts"
import { emptyGlobalCounts, emptyProjectCounts, OUTSIDE_WORKTREE } from "../counts"
import { ClockContext, createClockHub, useNow } from "../stats/clock"
import { formatDuration, formatTokens, formatUSD } from "../stats/format"
import type { ShellActivity } from "../stats/shells"
import { shellsByProject } from "../stats/shells"
import { movingSpeed, type Speeds, useSpeeds } from "../stats/speed"
import { durationLabels, StatsStrip } from "../stats/StatsStrip"
import { totalTokens, type TokenLike } from "../stats/tokens"
import type { SubagentActivity } from "../subagents"
import { normalizePath } from "../worktrees"
import {
  activityLabel,
  entryName,
  projectSource,
  sortActivities,
  visibleBuckets,
  worktreeLabel,
  type WorktreeBucket,
} from "./rows"
import { createSyncRetries } from "./sync-retry"
import { useOptionalPanel } from "./use-panel"

const muted = "color:var(--v2-text-text-muted, currentColor)"
const headerButton =
  "box-sizing:border-box;display:flex;align-items:center;gap:0.5em;min-width:0;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"

/** How many shell rows a project lists before folding the rest into a count. */
const SHELL_ROWS = 5

/** The title of a usage readout: every part named, with its full count. */
function tokenBreakdown(tokens: TokenLike): string {
  return [
    `${t("tokens.input")}: ${tokens.input}`,
    `${t("tokens.output")}: ${tokens.output}`,
    `${t("tokens.reasoning")}: ${tokens.reasoning}`,
    `${t("tokens.cacheRead")}: ${tokens.cache.read}`,
    `${t("tokens.cacheWrite")}: ${tokens.cache.write}`,
  ].join(" · ")
}

/** A project with its counts, running shells, and the name and path the agents tab shows for it. */
interface ProjectRow {
  id: string
  name: string
  path?: string
  counts: ProjectCounts
  shells: readonly ShellActivity[]
  current: boolean
}

/**
 * The trigger of the agents tab: its title and the project's running-subagent badge. It reads the routed session
 * where it renders, so a session switch updates the count without a remount.
 */
export function AgentsTabLabel(props: { session: MountedSession }): JSX.Element {
  const aggregate = useAggregate()
  return (
    <Show when={props.session} keyed>
      {(session) => {
        const counts = () => aggregate.project(projectSource(session))
        return (
          <span style="display:inline-flex;align-items:center;gap:0.35em">
            <span>{t("panel.agents")}</span>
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
 * The agents tab: every running subagent of the server, in every project, under one total. Projects are listed
 * with their agents' count, the current project first, and each project opens into its worktrees (or its agents
 * outside them). A click on a header folds it, and a click on an agent opens its session.
 */
export function AgentsView(props: { session: MountedSession }): JSX.Element {
  const panel = useOptionalPanel()
  // Outside a panel, such as in the floating widget, the view is shown whenever it renders. A hidden panel
  // aggregates nothing: the counts are read only while visible, and the memos recompute them when it shows again.
  const visible = () => panel?.visible() ?? true
  // One clock for the whole view: every elapsed readout under it ticks from this single timer.
  const clock = createClockHub(visible)
  const aggregate = useAggregate()
  const data = () => props.session.server.data
  // The window's shared speeds: a remount of this view reads the series already gathered, losing no reading.
  const speeds = useSpeeds()
  const global = createMemo(() => (visible() ? aggregate.global() : emptyGlobalCounts()))
  const total = createMemo(() => global().total)
  const activities = createMemo(() =>
    [...global().byProject.values()].flatMap((counts) => [...counts.byWorktree.values()].flat()),
  )
  const currentProjectID = () => props.session.project?.id

  const projectOf = (projectID: string): CountsProject | undefined => data().project?.get?.(projectID)

  // Shells come from the same aggregate as the counts; a job store that failed left them empty.
  const shells = createMemo((): readonly ShellActivity[] => (visible() ? aggregate.shells() : []))
  const shellsOf = createMemo(() => shellsByProject(shells()))

  const rows = createMemo(() => {
    const byProject = global().byProject
    const shellsByID = shellsOf()
    // A project is listed when it has agents or shells, so a project running only shell commands still shows.
    const ids = new Set<string>([...byProject.keys(), ...shellsByID.keys()])
    const list: ProjectRow[] = []
    for (const id of ids) {
      const counts = byProject.get(id) ?? emptyProjectCounts()
      const projectShells = shellsByID.get(id) ?? []
      if (counts.total === 0 && projectShells.length === 0) continue
      // Shells of an unknown project never make a row of their own: they join the unknown-project row when agents
      // already show one, and otherwise stay in the strip's summary only.
      if (id === "" && counts.total === 0) continue
      const project = projectOf(id)
      const current = id === currentProjectID()
      // The current project's spelling comes from the app, which also carries worktrees found on disk.
      const path = (current ? props.session.project?.worktree : undefined) ?? project?.canonical
      const name =
        (current ? props.session.project?.name : undefined) ??
        project?.name ??
        (path === undefined ? id : entryName(path))
      list.push({ id, name, path, counts, shells: projectShells, current })
    }
    list.sort((left, right) => {
      if (left.current !== right.current) return left.current ? -1 : 1
      // The heaviest project first, counting both running agents and running shells.
      const leftRunning = left.counts.total + left.shells.length
      const rightRunning = right.counts.total + right.shells.length
      if (leftRunning !== rightRunning) return rightRunning - leftRunning
      if (left.name !== right.name) return left.name < right.name ? -1 : 1
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    })
    return list
  })
  // The rows are rebuilt on every job event. Key the render by project id and read the row inside the child, so
  // For moves existing DOM instead of recreating it (which would drop clicks and focus).
  const projectIDs = createMemo(() => rows().map((row) => row.id))
  const rowOf = createMemo(() => new Map(rows().map((row) => [row.id, row])))

  // The server still creating the session has nothing to read yet; an empty store of a ready session is just empty.
  const loading = () => props.session.pending

  const [collapsedProjects, setCollapsedProjects] = createStore<Record<string, boolean>>({})
  const [collapsedWorktrees, setCollapsedWorktrees] = createStore<Record<string, boolean>>({})
  const [collapsedShells, setCollapsedShells] = createStore<Record<string, boolean>>({})
  const toggleProject = (projectID: string): void => setCollapsedProjects(projectID, (value) => !value)
  const toggleWorktree = (key: string): void => setCollapsedWorktrees(key, (value) => !value)
  const toggleShells = (projectID: string): void => setCollapsedShells(projectID, (value) => !value)

  // A subagent's child session may not be in the store yet, so its activity has no directory and falls outside every
  // worktree. Ask the Data API for each such session once; a failure forgets it, so the next data event retries, and
  // a client without the sync API is left alone. No polling: the store's own updates re-run this. A restarted server
  // replaces its data store, so what was asked of the old one starts over with the new.
  let syncedData: ReturnType<typeof data>
  const synced = new Set<string>()
  createEffect(() => {
    const source = props.session.server.data
    if (syncedData !== source) {
      syncedData = source
      synced.clear()
    }
    const session = source.session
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

  // The branch of each shown worktree is read from synced VCS data; ask for it once per worktree while the tab is
  // shown. Only worktrees with agents are asked for, and a folded project asks for none, so other projects cost
  // nothing while idle.
  const shownWorktrees = createMemo(() => {
    const directories: string[] = []
    for (const row of rows()) {
      if (collapsedProjects[row.id] === true) continue
      for (const [directory, list] of row.counts.byWorktree) {
        if (directory === OUTSIDE_WORKTREE || list.length === 0) continue
        directories.push(directory)
      }
    }
    return directories
  })
  let requestedData: ReturnType<typeof data>
  const requested = new Set<string>()
  const retries = createSyncRetries()
  createKeyed(
    () =>
      (panel?.visible() ?? true)
        ? { directories: shownWorktrees(), retry: retries.retry(), data: props.session.server.data }
        : undefined,
    (sync) => {
      // The same restart rule as the session sync: a new data store forgets what the old one was asked for.
      if (requestedData !== sync.data) {
        requestedData = sync.data
        requested.clear()
      }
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
        previous.data === next.data &&
        previous.retry === next.retry &&
        previous.directories.length === next.directories.length &&
        previous.directories.every((directory, index) => directory === next.directories[index]),
    },
  )

  const content = (
    <div style="display:flex;flex-direction:column;gap:0.75em;padding:0.75em;font-size:0.9em">
      <header style="display:flex;align-items:baseline;gap:0.45em;flex-wrap:wrap">
        <Show when={shown(total(), hideZeros())}>
          <span aria-hidden="true" style="font-size:1.1em">
            ●
          </span>
          <span title={plural("subagents.running", total())} style="font-size:1.7em;font-weight:700;line-height:1">
            {total()}
          </span>
        </Show>
        <span style={muted}>{t("panel.agents")}</span>
        <Show when={loading()}>
          <span style={muted}>{t("panel.loading")}</span>
        </Show>
      </header>

      <StatsStrip session={props.session} agents={total()} speeds={speeds} />

      <Show when={!loading() && total() === 0 && aggregate.shells().length === 0}>
        <p style={`margin:0;${muted}`}>{t("agents.start")}</p>
      </Show>

      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:0.6em">
        <For each={projectIDs()}>
          {(id) => (
            <Show when={rowOf().get(id)}>
              {(row) => (
                <li>
                  <ProjectSection
                    session={props.session}
                    speeds={speeds}
                    row={row()}
                    collapsed={collapsedProjects[id] === true}
                    onToggle={() => toggleProject(id)}
                    shellsCollapsed={collapsedShells[id] === true}
                    onToggleShells={() => toggleShells(id)}
                    worktreeCollapsed={(key) => collapsedWorktrees[key] === true}
                    onToggleWorktree={toggleWorktree}
                  />
                </li>
              )}
            </Show>
          )}
        </For>
      </ul>
    </div>
  )
  return <ClockContext.Provider value={clock}>{content}</ClockContext.Provider>
}

/**
 * One project: a folding header with its name, path, branch and count, then its agents and, in their own folding
 * block, the shell commands running in it. A project whose agents all run in one worktree shows that worktree's
 * branch in the header and its agents directly below; any other project folds each worktree and the outside agents
 * on their own. The header badge counts agents only; the shells block carries the shell count.
 */
function ProjectSection(props: {
  session: MountedSession
  speeds: Speeds
  row: ProjectRow
  collapsed: boolean
  onToggle: () => void
  shellsCollapsed: boolean
  onToggleShells: () => void
  worktreeCollapsed: (key: string) => boolean
  onToggleWorktree: (key: string) => void
}): JSX.Element {
  const ctx = usePlugin()
  const aggregate = useAggregate()
  const locale = () => ctx.locale.locale()
  // The project's own usage, from the aggregate's per-project buckets: never the server-wide number of the strip.
  const usage = createMemo(() => aggregate.usage({ id: props.row.id }))
  const root = () => props.row.path ?? ""
  // Outside agents are keyed by the project's root, so two projects fold independently.
  const outsideKey = () => `${normalizePath(root())}\n${OUTSIDE_WORKTREE}`
  const keyOf = (directory: string): string =>
    directory === OUTSIDE_WORKTREE ? outsideKey() : normalizePath(directory)
  // The branch of a worktree comes from the VCS data the view already syncs for every worktree with agents.
  const branch = (directory: string | undefined): string | undefined =>
    directory === undefined
      ? undefined
      : props.session.server.data.location.vcs.info({ directory })?.branch.current
  const groups = createMemo(() => {
    const buckets: WorktreeBucket[] = []
    let outside: SubagentActivity[] = []
    for (const [directory, activities] of props.row.counts.byWorktree) {
      if (activities.length === 0) continue
      if (directory === OUTSIDE_WORKTREE) outside = activities
      else buckets.push({ directory, activities })
    }
    buckets.sort((left, right) => {
      if (left.activities.length !== right.activities.length) return right.activities.length - left.activities.length
      return left.directory < right.directory ? -1 : left.directory > right.directory ? 1 : 0
    })
    return visibleBuckets(buckets, outside)
  })
  // The groups are rebuilt with every count. Key the render by directory and read the group inside the child.
  const nested = createMemo(() => groups().nested ?? [])
  const nestedDirectories = createMemo(() => nested().map((group) => group.directory))
  const nestedGroupOf = createMemo(() => new Map(nested().map((group) => [group.directory, group])))
  return (
    <section style="display:flex;flex-direction:column;gap:0.3em">
      <button
        type="button"
        onClick={props.onToggle}
        title={props.row.path}
        aria-expanded={!props.collapsed}
        style={`${headerButton};font-weight:600`}
      >
        <span aria-hidden="true" style="display:inline-flex;align-self:center;flex:none">
          <ctx.ui.Icon name={props.collapsed ? "chevron-right" : "chevron-down"} size="small" />
        </span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{props.row.name}</span>
        <Show when={props.row.path}>
          {(path) => (
            <span
              title={path()}
              style={`${muted};font-size:0.85em;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`}
            >
              {path()}
            </span>
          )}
        </Show>
        <Show when={branch(groups().single?.directory)}>
          {(name) => (
            <span style={`${muted};font-size:0.85em;font-weight:400;min-width:0;display:inline-flex;align-items:center;gap:0.3em;overflow:hidden`}>
              <span aria-hidden="true" style="display:inline-flex;flex:none">
                <ctx.ui.Icon name="branch" size="small" />
              </span>
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{name()}</span>
            </span>
          )}
        </Show>
        <Show when={usage().sessions > 0}>
          <span class="ow-metric" title={tokenBreakdown(usage().tokens)}>
            ⇅ {formatTokens(totalTokens(usage().tokens), locale())}
          </span>
          <span class="ow-metric" title={`$${usage().cost.toFixed(4)}`}>
            {formatUSD(usage().cost, locale())}
          </span>
        </Show>
        <span style="margin-left:auto;flex:none">
          <SubagentBadge count={props.row.counts.total} compact />
        </span>
      </button>
      <Show when={!props.collapsed}>
        <Show
          when={groups().single}
          fallback={
            <div style="display:flex;flex-direction:column;gap:0.4em;padding-left:0.75em">
              <For each={nestedDirectories()}>
                {(directory) => (
                  <AgentGroup
                    session={props.session}
                    speeds={props.speeds}
                    root={root()}
                    directory={directory}
                    activities={nestedGroupOf().get(directory)?.activities ?? []}
                    collapsed={props.worktreeCollapsed(keyOf(directory))}
                    onToggle={() => props.onToggleWorktree(keyOf(directory))}
                  />
                )}
              </For>
              <Show when={groups().outside.length > 0}>
                <AgentGroup
                  session={props.session}
                  speeds={props.speeds}
                  root={root()}
                  activities={groups().outside}
                  collapsed={props.worktreeCollapsed(outsideKey())}
                  onToggle={() => props.onToggleWorktree(outsideKey())}
                />
              </Show>
            </div>
          }
        >
          {(single) => (
            <ActivityList
              session={props.session}
              speeds={props.speeds}
              root={root()}
              activities={single().activities}
            />
          )}
        </Show>
        <Show when={props.row.shells.length > 0}>
          <section style="display:flex;flex-direction:column;gap:0.2em">
            <button
              type="button"
              onClick={props.onToggleShells}
              aria-expanded={!props.shellsCollapsed}
              style={`${headerButton};font-weight:600`}
            >
              <span aria-hidden="true" style="display:inline-flex;align-self:center;flex:none">
                <ctx.ui.Icon name={props.shellsCollapsed ? "chevron-right" : "chevron-down"} size="small" />
              </span>
              <span aria-hidden="true" style={`${muted};display:inline-flex;align-self:center`}>
                <ctx.ui.Icon name="terminal" size="small" />
              </span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{t("shells.label")}</span>
              <span style={`${muted};margin-left:auto;flex:none`}>[● {props.row.shells.length}]</span>
            </button>
            <Show when={!props.shellsCollapsed}>
              <ShellList shells={props.row.shells} />
            </Show>
          </section>
        </Show>
      </Show>
    </section>
  )
}

/**
 * A project's running shells: one row each with its elapsed time, the command and directory in the title, and the
 * rest folded into a count after a few rows.
 */
function ShellList(props: { shells: readonly ShellActivity[] }): JSX.Element {
  const ctx = usePlugin()
  // The view's clock ticks only while the panel is visible and something runs, so a hidden panel holds no timer.
  const now = useNow(() => props.shells.length)
  return (
    <div style="display:flex;flex-direction:column;gap:0.1em;padding-left:0.75em">
      <For each={props.shells.slice(0, SHELL_ROWS)}>
        {(shell) => (
          <div class="ow-work-row" title={[shell.command, shell.directory].filter(Boolean).join("\n")}>
            <span aria-hidden="true" style={`${muted};display:inline-flex;align-self:center;flex:none`}>
              <ctx.ui.Icon name="terminal" size="small" />
            </span>
            <span class="ow-work-command">{t("shells.row")}</span>
            <Show when={shell.started}>
              {(started) => (
                <>
                  <Leader />
                  <span class="ow-elapsed">{formatDuration(now() - started(), durationLabels())}</span>
                </>
              )}
            </Show>
          </div>
        )}
      </For>
      <Show when={props.shells.length > SHELL_ROWS}>
        <span class="ow-stats-muted">+{props.shells.length - SHELL_ROWS}</span>
      </Show>
    </div>
  )
}

/**
 * One foldable group of a project's agents: a worktree with its branch, or the agents outside every worktree. Its
 * header counts the agents and its list opens their sessions.
 */
function AgentGroup(props: {
  session: MountedSession
  speeds: Speeds
  root: string
  directory?: string
  activities: readonly SubagentActivity[]
  collapsed: boolean
  onToggle: () => void
}): JSX.Element {
  const ctx = usePlugin()
  const branch = () =>
    props.directory === undefined
      ? undefined
      : props.session.server.data.location.vcs.info({ directory: props.directory })?.branch.current
  const title = () =>
    props.directory === undefined ? t("panel.outside") : worktreeLabel(props.root, props.directory)
  return (
    <section style="display:flex;flex-direction:column;gap:0.2em">
      <button
        type="button"
        onClick={props.onToggle}
        title={props.directory}
        aria-expanded={!props.collapsed}
        style={`${headerButton};font-weight:600`}
      >
        <span aria-hidden="true" style="display:inline-flex;align-self:center;flex:none">
          <ctx.ui.Icon name={props.collapsed ? "chevron-right" : "chevron-down"} size="small" />
        </span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{title()}</span>
        <Show when={branch()}>
          {(name) => (
            <span style={`${muted};font-size:0.85em;font-weight:400;min-width:0;display:inline-flex;align-items:center;gap:0.3em;overflow:hidden`}>
              <span aria-hidden="true" style="display:inline-flex;flex:none">
                <ctx.ui.Icon name="branch" size="small" />
              </span>
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{name()}</span>
            </span>
          )}
        </Show>
        <span style="margin-left:auto;flex:none">
          <SubagentBadge count={props.activities.length} compact />
        </span>
      </button>
      <Show when={!props.collapsed}>
        <ActivityList
          session={props.session}
          speeds={props.speeds}
          root={props.root}
          activities={props.activities}
        />
      </Show>
    </section>
  )
}

function ActivityList(props: {
  session: MountedSession
  speeds: Speeds
  root: string
  activities: readonly SubagentActivity[]
}): JSX.Element {
  const ctx = usePlugin()
  const locale = () => ctx.locale.locale()
  // The view's clock ticks only while the panel is visible and agents run, so a hidden panel holds no timer.
  const now = useNow(() => props.activities.length)
  // The activities are rebuilt with every count and re-sorted on every read. Key the render by job id and read
  // the activity inside the child, so a status change updates the existing buttons instead of recreating them.
  const sorted = createMemo(() => sortActivities(props.activities))
  const jobIDs = createMemo(() => sorted().map((activity) => activity.jobID))
  const activityOf = createMemo(() => new Map(sorted().map((activity) => [activity.jobID, activity])))
  return (
    <ul style="list-style:none;margin:0;padding:0 0 0 0.75em;display:flex;flex-direction:column;gap:0.1em">
      <For each={jobIDs()}>
        {(jobID) => (
          <Show when={activityOf().get(jobID)}>
            {(activity) => (
              <li>
                <button
                  type="button"
                  onClick={() => openActivity(ctx, props.session, activity())}
                  title={activity().description ?? activity().agent ?? activity().sessionID}
                  style="box-sizing:border-box;display:flex;align-items:baseline;gap:0.4em;min-width:0;width:100%;padding:0.15em 0.35em;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer"
                >
                  <span style="flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">
                    {activity().agent ?? activity().jobID}
                  </span>
                  <Show when={activity().description}>
                    <span style={`${muted};flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`}>
                      {activity().description}
                    </span>
                  </Show>
                  <Show when={activity().started || activityLabel(props.root, activity())}>
                    <Leader />
                  </Show>
                  <Show when={activity().started}>
                    {(started) => (
                      <span class="ow-elapsed">· {formatDuration(now() - started(), durationLabels())}</span>
                    )}
                  </Show>
                  <Show when={movingSpeed(props.speeds.speed(activity().sessionID))}>
                    {(reading) => (
                      <span class="ow-metric" title={t("stats.speedHint")}>
                        ⚡ {formatTokens(reading().tokensPerSecond, locale())}
                      </span>
                    )}
                  </Show>
                  <Show when={activityLabel(props.root, activity())}>
                    {(label) => (
                      <span
                        title={activity().directory}
                        style={`${muted};font-size:0.85em;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap`}
                      >
                        · {label()}
                      </span>
                    )}
                  </Show>
                </button>
              </li>
            )}
          </Show>
        )}
      </For>
    </ul>
  )
}
