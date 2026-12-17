import type { MountedSession } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createMemo, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useAggregate } from "../aggregate"
import type { AgentNode } from "../agents/tree"
import { emptyAgentTree } from "../agents/tree"
import { Leader } from "../components/Leader"
import { SubagentBadge } from "../components/SubagentBadge"
import { hideZeros, shown } from "../components/zero-setting"
import { plural, t } from "../copy"
import type { CountsProject, ProjectCounts } from "../counts"
import { emptyGlobalCounts, emptyProjectCounts, OUTSIDE_WORKTREE } from "../counts"
import { ClockContext, createClockHub, useNow } from "../stats/clock"
import { formatDuration, formatTokens, formatUSD } from "../stats/format"
import type { ShellActivity } from "../stats/shells"
import { shellsByProject } from "../stats/shells"
import type { Speeds } from "../stats/speed"
import { useSpeeds } from "../stats/speed"
import { durationLabels, StatsStrip } from "../stats/StatsStrip"
import { totalTokens, type TokenLike } from "../stats/tokens"
import { collectWorktrees, matchWorktree, normalizePath } from "../worktrees"
import { AgentTree } from "./AgentTree"
import { entryName, projectSource, worktreeLabel } from "./rows"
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

/** Whether a node or its subtree is a placeholder: a job named a session the store does not have yet. */
function missingBelow(node: AgentNode): boolean {
  return node.missing || node.children.some((child) => missingBelow(child))
}

/** A project with its counts, running shells, and the name, path and worktrees the agents tab shows for it. */
interface ProjectRow {
  id: string
  name: string
  path?: string
  counts: ProjectCounts
  shells: readonly ShellActivity[]
  current: boolean
  /** Every directory the project can run in, so a root agent groups under the worktree it runs in. */
  worktrees: readonly string[]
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

/**
 * The agents tab: the server's primary agents with their subagents as a forest per project, and every running agent
 * under one total. Projects are listed with their subagent count, the current project first, and each project opens
 * into its worktrees (or its agents outside them). A click on a header folds it, and a click on an agent opens its
 * session.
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
  // The whole agent forest. The header counts every running agent, while the tab, project and widget badges keep
  // counting running subagents (counts.ts): the tree is the whole picture, the badges the subagent load.
  const tree = createMemo(() => (visible() ? aggregate.agents() : emptyAgentTree()))
  const running = createMemo(() => tree().running)
  // The roots of each project, keyed like the counts (a root without a project files under the empty key).
  const rootsByProject = createMemo(() => {
    const map = new Map<string, AgentNode[]>()
    for (const root of tree().roots) {
      const id = root.projectID ?? OUTSIDE_WORKTREE
      const list = map.get(id)
      if (list === undefined) map.set(id, [root])
      else list.push(root)
    }
    return map
  })
  const rootsOf = (projectID: string): readonly AgentNode[] => rootsByProject().get(projectID) ?? []
  const rootRunning = (projectID: string): number =>
    rootsOf(projectID).reduce((sum, root) => sum + root.runningTotal, 0)
  const currentProjectID = () => props.session.project?.id

  const projectOf = (projectID: string): CountsProject | undefined => data().project?.get?.(projectID)

  // Shells come from the same aggregate as the counts; a job store that failed left them empty.
  const shells = createMemo((): readonly ShellActivity[] => (visible() ? aggregate.shells() : []))
  const shellsOf = createMemo(() => shellsByProject(shells()))

  const rows = createMemo(() => {
    const byProject = global().byProject
    const shellsByID = shellsOf()
    // A project is listed when it has agents, a tree root or shells, so a project running only shell commands or
    // showing only an idle primary agent still shows.
    const ids = new Set<string>([...byProject.keys(), ...shellsByID.keys(), ...rootsByProject().keys()])
    const list: ProjectRow[] = []
    for (const id of ids) {
      const counts = byProject.get(id) ?? emptyProjectCounts()
      const projectShells = shellsByID.get(id) ?? []
      const roots = rootsOf(id)
      if (counts.total === 0 && projectShells.length === 0 && roots.length === 0) continue
      // Shells of an unknown project never make a row of their own: they join the unknown-project row when agents
      // already show one, and otherwise stay in the strip's summary only.
      if (id === "" && counts.total === 0 && roots.length === 0) continue
      const project = projectOf(id)
      const current = id === currentProjectID()
      // The current project's spelling comes from the app, which also carries worktrees found on disk.
      const path = (current ? props.session.project?.worktree : undefined) ?? project?.canonical
      const name =
        (current ? props.session.project?.name : undefined) ??
        project?.name ??
        (path === undefined ? id : entryName(path))
      const scope = current
        ? props.session.project
        : project === undefined
          ? undefined
          : { ...project, worktree: project.canonical }
      list.push({ id, name, path, counts, shells: projectShells, current, worktrees: collectWorktrees(scope) })
    }
    list.sort((left, right) => {
      if (left.current !== right.current) return left.current ? -1 : 1
      // The heaviest project first, counting running subagents, tree agents and running shells.
      const leftRunning = left.counts.total + left.shells.length + rootRunning(left.id)
      const rightRunning = right.counts.total + right.shells.length + rootRunning(right.id)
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

  // A job may name a child session the store does not have yet, so the tree shows it as a placeholder. Ask the Data
  // API for each such root's children once per Data generation; a failure forgets the root, so a bounded retry runs
  // again, and a client without the sync API is left alone. No polling: the store's own update after a sync re-runs
  // this, and the set keeps it from repeating. A restarted server replaces its data store, so what was asked of the
  // old one starts over with the new.
  const missingRoots = createMemo(() =>
    tree()
      .roots.filter((root) => missingBelow(root))
      .map((root) => root.sessionID),
  )
  let childSyncedData: ReturnType<typeof data>
  const childSynced = new Set<string>()
  const childRetries = createSyncRetries()
  createKeyed(
    () =>
      (panel?.visible() ?? true)
        ? { roots: missingRoots(), retry: childRetries.retry(), data: props.session.server.data }
        : undefined,
    (sync) => {
      if (childSyncedData !== sync.data) {
        childSyncedData = sync.data
        childSynced.clear()
      }
      // A root that left the list no longer needs its budget; the listed ones keep their counts.
      childRetries.reset(sync.roots)
      const session = sync.data.session
      const syncChildren = session.sync
      if (typeof syncChildren !== "function") return
      for (const rootID of sync.roots) {
        if (childSynced.has(rootID)) continue
        childSynced.add(rootID)
        void syncChildren.call(session, rootID, { children: true }).then(
          () => childRetries.succeeded(rootID),
          () => {
            childSynced.delete(rootID)
            // Bumping the retry counter re-runs this root a bounded number of times.
            childRetries.failed(rootID)
          },
        )
      }
    },
    {
      equals: (previous, next) =>
        previous.data === next.data &&
        previous.retry === next.retry &&
        previous.roots.length === next.roots.length &&
        previous.roots.every((root, index) => root === next.roots[index]),
    },
  )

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
        <Show when={shown(running(), hideZeros())}>
          <span aria-hidden="true" style="font-size:1.1em">
            ●
          </span>
          <span title={plural("subagents.running", running())} style="font-size:1.7em;font-weight:700;line-height:1">
            {running()}
          </span>
        </Show>
        <span style={muted}>{t("panel.agents")}</span>
        <Show when={loading()}>
          <span style={muted}>{t("panel.loading")}</span>
        </Show>
      </header>

      <StatsStrip session={props.session} agents={tree().runningSubagents} speeds={speeds} />

      <Show when={!loading() && tree().roots.length === 0 && aggregate.shells().length === 0}>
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
                    roots={rootsOf(id)}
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

/** A worktree with the root agents that run in it, as a project groups them. */
interface RootBucket {
  directory: string
  roots: AgentNode[]
}

/**
 * Decides how a project's roots group: one worktree when nothing runs outside it (merged into the project row),
 * otherwise every worktree with roots and the outside roots on their own. Mirrors `visibleBuckets` for the tree.
 */
function visibleRootBuckets(
  buckets: readonly RootBucket[],
  outside: readonly AgentNode[],
): { single?: RootBucket; nested?: RootBucket[]; outside: readonly AgentNode[] } {
  const filled = buckets.filter((bucket) => bucket.roots.length > 0)
  if (filled.length === 1 && outside.length === 0) return { single: filled[0], outside }
  return { nested: filled, outside }
}

/**
 * One project: a folding header with its name, path, branch and subagent count, then its agent forest and, in their
 * own folding block, the shell commands running in it. A project whose roots all run in one worktree shows that
 * worktree's branch in the header and its forest directly below; any other project folds each worktree and the
 * outside roots on their own. The header badge counts running subagents (counts.ts); the shells block carries the
 * shell count.
 */
function ProjectSection(props: {
  session: MountedSession
  speeds: Speeds
  row: ProjectRow
  roots: readonly AgentNode[]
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
    const buckets: RootBucket[] = []
    const outside: AgentNode[] = []
    for (const entry of props.roots) {
      // A root groups by the worktree its own directory falls in, like an activity did.
      const matched =
        entry.directory === undefined ? undefined : matchWorktree(entry.directory, props.row.worktrees)
      if (matched === undefined) {
        outside.push(entry)
        continue
      }
      const bucket = buckets.find((candidate) => candidate.directory === matched)
      if (bucket === undefined) buckets.push({ directory: matched, roots: [entry] })
      else bucket.roots.push(entry)
    }
    const running = (bucket: RootBucket): number =>
      bucket.roots.reduce((sum, entry) => sum + entry.runningTotal, 0)
    buckets.sort((left, right) => {
      const byRunning = running(right) - running(left)
      if (byRunning !== 0) return byRunning
      return left.directory < right.directory ? -1 : left.directory > right.directory ? 1 : 0
    })
    return visibleRootBuckets(buckets, outside)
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
        <span title={plural("agents.subagents", props.row.counts.total)} style="margin-left:auto;flex:none">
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
                    roots={nestedGroupOf().get(directory)?.roots ?? []}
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
                  roots={groups().outside}
                  collapsed={props.worktreeCollapsed(outsideKey())}
                  onToggle={() => props.onToggleWorktree(outsideKey())}
                />
              </Show>
            </div>
          }
        >
          {(single) => (
            <AgentTree
              session={props.session}
              speeds={props.speeds}
              roots={single().roots}
              current={props.session.id}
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
 * One foldable group of a project's agents: a worktree with its branch, or the roots outside every worktree. Its
 * header counts the running agents of the group and its forest opens their sessions.
 */
function AgentGroup(props: {
  session: MountedSession
  speeds: Speeds
  root: string
  directory?: string
  roots: readonly AgentNode[]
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
  // The badge keeps the panel's subagent meaning: a running root itself is not a subagent.
  const running = () =>
    props.roots.reduce((sum, root) => sum + root.runningTotal - (root.status === "running" ? 1 : 0), 0)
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
        <span title={plural("agents.subagents", running())} style="margin-left:auto;flex:none">
          <SubagentBadge count={running()} compact />
        </span>
      </button>
      <Show when={!props.collapsed}>
        <AgentTree session={props.session} speeds={props.speeds} roots={props.roots} current={props.session.id} />
      </Show>
    </section>
  )
}
