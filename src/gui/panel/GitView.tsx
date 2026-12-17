import type { MountedSession } from "@opencode/plugin/gui"
import { createKeyed, createLatest, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js"
import { t } from "../copy"
import type { definition } from "../definition"
import type { FileChange } from "../git"
import { aggregate, relativePath, statusMap } from "../git"
import { gitAutoRefreshEnabled, gitRefreshInterval } from "../settings/store"
import { isPathInside, matchWorktree, normalizePath } from "../worktrees"
import { debounced } from "./debounce"
import { stepTouchesWorktree } from "./file-events"
import { GitTree, STATUS_COLOR, subscribeFileEvents, TreeServiceRow } from "./GitTree"
import { createPoll } from "./poll"
import {
  diffLines,
  entryPath,
  errorMessage,
  fileInDirectory,
  matchChange,
  normalizeChanges,
  statusLetter,
  withCurrentWorktree,
  worktreeLabel,
} from "./rows"
import { createSyncRetries } from "./sync-retry"
import { useOptionalPanel } from "./use-panel"
import { useWorktrees } from "./use-worktrees"

const muted = "color:var(--v2-text-text-muted, currentColor)"

function statusColor(status: FileChange["status"]): string {
  return STATUS_COLOR[status]
}

/**
 * The git tab: a worktree selector, the VCS status summary, the file tree with change markers, and the selected
 * file's change. Statuses and directory listings load only while the tab is visible; quick worktree switches are
 * debounced, so only the last choice is requested.
 */
export function GitView(props: { session: MountedSession }): JSX.Element {
  const ctx = usePlugin<typeof definition>()
  const panel = useOptionalPanel()
  // Outside a panel, such as in the floating widget, the view is shown whenever it renders.
  const visible = () => panel?.visible() ?? true
  const source = useWorktrees(ctx, props.session)
  const choices = createMemo(() => withCurrentWorktree(source.worktrees(), props.session.directory))
  const [picked, setPicked] = createSignal<{ key: string; directory: string }>()
  const selected = createMemo(() => {
    const pick = picked()
    if (pick !== undefined && pick.key === props.session.key) return pick.directory
    // Default to the worktree containing the session's directory, so the chip, the requests and the tree
    // all name one directory; a session outside every worktree (or with no worktrees) keeps its own.
    return matchWorktree(props.session.directory, choices()) ?? props.session.directory
  })
  const [selectedFile, setSelectedFile] = createSignal<string>()
  const root = () => props.session.project?.worktree ?? props.session.directory
  const activeWorktree = createMemo(() => matchWorktree(selected(), choices()) ?? selected())
  const isActive = (candidate: string) => normalizePath(candidate) === normalizePath(activeWorktree())

  // Requests follow a debounced directory, and only while the tab is visible.
  const directory = debounced(() => (visible() ? selected() : undefined), 120)
  // A retry or a server event bumps this counter; it is part of the request key, so statuses, the tree and the
  // open diff run again for the same worktree. Polling below bumps `pollTick` instead: a periodic re-read must
  // update statuses and the tree, but not re-fetch an open diff every few seconds.
  const [refresh, setRefresh] = createSignal(0)
  // Statuses and the tree follow both counters; the diff key follows `refresh` only.
  const [pollTick, setPollTick] = createSignal(0)
  let refreshTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(refreshTimer))
  const scheduleRefresh = (): void => {
    if (refreshTimer !== undefined) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined
      setRefresh((value) => value + 1)
    }, 300)
  }
  const statuses = createLatest(
    () => {
      const target = directory()
      return target === undefined ? undefined : { target, refresh: refresh() + pollTick() }
    },
    (query, signal) => ctx.client.vcs.status({ location: { directory: query.target } }, { signal }),
  )
  const retryStatuses = () => setRefresh((value) => value + 1)
  // createLatest keeps the last result while the next request runs; ignore one that belongs to another directory.
  const statusResult = createMemo(() => {
    const latest = statuses.latest
    if (latest === undefined) return undefined
    return normalizePath(latest.location.directory) === normalizePath(selected()) ? latest : undefined
  })
  // The debounced request has not started yet for a newly selected worktree.
  const waiting = () => statuses.loading || normalizePath(directory() ?? "") !== normalizePath(selected())
  const failed = () => statuses.error !== undefined
  const files = () => (failed() ? [] : statusResult()?.data ?? [])
  const changes = createMemo(() => {
    if (failed()) return new Map<string, FileChange>()
    const target = statusResult()?.location.directory ?? selected()
    const mapped = new Map<string, FileChange>()
    for (const [file, change] of statusMap(files())) mapped.set(relativePath(target, file) ?? file, change)
    return normalizeChanges(mapped)
  })
  const summary = createMemo(() => aggregate(files()))
  const branch = () =>
    selected() === "" ? undefined : props.session.server.data.location.vcs.info({ directory: selected() })?.branch.current
  const retries = createSyncRetries()
  const synced = new Set<string>()
  // A branch or worktree event forces a sync of the shown worktree again, even after its first success.
  const [syncAttempt, setSyncAttempt] = createSignal(0)
  createKeyed(
    () => (visible() ? { target: selected(), retry: retries.retry(), attempt: syncAttempt() } : undefined),
    (sync) => {
      const key = normalizePath(sync.target)
      // A worktree that left the selection no longer needs its budget; the current one keeps its count.
      retries.reset([key])
      if (synced.has(key)) return
      synced.add(key)
      void props.session.server.data.location.vcs.sync({ directory: sync.target }).then(
        () => retries.succeeded(key),
        () => {
          synced.delete(key)
          // Bumping the retry counter re-runs this key a bounded number of times.
          retries.failed(key)
        },
      )
    },
    {
      equals: (previous, next) =>
        previous.target === next.target && previous.retry === next.retry && previous.attempt === next.attempt,
    },
  )

  // A file event in the shown worktree refreshes its statuses and the open diff. A relative file is taken from
  // the event's directory (which may be a subdirectory or an ancestor of the shown worktree), then checked
  // against the selection on segment boundaries.
  const fileOfSelected = (file: string, location: string | undefined): boolean => {
    const target = selected()
    if (target === "") return false
    const base = location !== undefined && location !== "" ? location : target
    return fileInDirectory(target, entryPath(base, file))
  }

  onCleanup(
    subscribeFileEvents(props.session, (event) => {
      if (fileOfSelected(event.file, event.directory)) scheduleRefresh()
    }),
  )

  // Server 2.5.1 publishes no file events for ordinary edits, so the tree also follows the step events that do
  // list the files a step touched, whether it ended or failed. A step reports paths relative to its own
  // directory, which may be the worktree, a subdirectory of it, or a root above it; `vcs.branch.updated` below
  // filters its location the same way. Tool and execution events carry no file list, and the poll below covers
  // edits that produce no event at all.
  const stepTouched = (event: { data: { files?: readonly string[] }; location?: { directory?: string } }): void => {
    if (!stepTouchesWorktree(selected(), { files: event.data.files, directory: event.location?.directory })) return
    scheduleRefresh()
  }
  onCleanup(props.session.server.data.on("session.step.ended", stepTouched))
  onCleanup(props.session.server.data.on("session.step.failed", stepTouched))

  // The server emits no file event for edits made outside the agent (an external editor, a build), so nothing
  // would refresh the tree for them: polling is the deliberate fallback. A tick bumps `pollTick`, so statuses
  // and the tree are re-read (one local git status of the shown worktree plus a re-list of the cached
  // directories) while an open diff keeps its request: polling must not make the diff flicker.
  // The interval and the switch come from the plugin settings, 3 s by default; turning auto-refresh off leaves
  // only the events. Hiding the tab or the document stops it entirely.
  const [hidden, setHidden] = createSignal(document.hidden)
  const onVisibility = (): void => {
    setHidden(document.hidden)
  }
  document.addEventListener("visibilitychange", onVisibility)
  onCleanup(() => document.removeEventListener("visibilitychange", onVisibility))
  const live = (): boolean => visible() && !hidden()
  // The poll is recreated when the condition flips or the saved interval changes; its cleanup cancels an armed
  // tick, so a hidden tab, a hidden document or a disabled auto-refresh does not even wake up once.
  createEffect(() => {
    const autoRefresh = gitAutoRefreshEnabled(ctx.stores.settings.value.gitAutoRefresh)
    const interval = gitRefreshInterval(ctx.stores.settings.value.gitRefreshMs)
    if (!live() || !autoRefresh) return
    const poll = createPoll(() => setPollTick((value) => value + 1), interval, live)
    onCleanup(() => poll.dispose())
  })

  // Branch and worktree changes drop the synced branch and the worktree list's cache, then ask again.
  let resyncTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => clearTimeout(resyncTimer))
  const resync = (): void => {
    source.refresh()
    const target = selected()
    if (target === "") return
    props.session.server.data.location.vcs.invalidate({ directory: target })
    synced.delete(normalizePath(target))
    setSyncAttempt((value) => value + 1)
  }
  // A branch can update many times in a row (a rebase, a checkout of several files); one resync after the burst
  // is enough. It also refreshes the statuses, like the event did before.
  const scheduleResync = (): void => {
    if (resyncTimer !== undefined) clearTimeout(resyncTimer)
    resyncTimer = setTimeout(() => {
      resyncTimer = undefined
      resync()
      setRefresh((value) => value + 1)
    }, 300)
  }

  onCleanup(
    props.session.server.data.on("vcs.branch.updated", (event) => {
      const target = selected()
      if (target === "") return
      const location = event.location?.directory
      // The event may name the worktree itself, one of its subdirectories, or a root above it.
      if (location !== undefined && !isPathInside(target, location) && !isPathInside(location, target)) return
      scheduleResync()
    }),
  )

  onCleanup(
    props.session.server.data.on("worktree.updated", (event) => {
      const projectID = props.session.project?.id
      if (projectID !== undefined && event.data.projectID !== projectID) return
      resync()
      scheduleRefresh()
    }),
  )

  // The header's refresh button asks for everything at once, without waiting for the debounce.
  const refreshAll = (): void => {
    if (resyncTimer !== undefined) {
      clearTimeout(resyncTimer)
      resyncTimer = undefined
    }
    resync()
    setRefresh((value) => value + 1)
  }

  const pick = (candidate: string): void => {
    setPicked({ key: props.session.key, directory: candidate })
    setSelectedFile(undefined)
  }

  const diffKey = (): string | undefined => {
    const file = selectedFile()
    if (file === undefined || !visible()) return undefined
    return `${selected()}\n${file}\n${refresh()}`
  }
  const diff = createLatest(diffKey, async (key, signal) => {
    const separator = key.indexOf("\n")
    const last = key.lastIndexOf("\n")
    const target = key.slice(0, separator)
    const file = key.slice(separator + 1, last)
    const result = await ctx.client.vcs.diff(
      { location: { directory: target }, mode: "working", untracked: "files" },
      { signal },
    )
    return result.data.find((entry) => normalizePath(relativePath(target, entry.file) ?? entry.file) === normalizePath(file))
  })
  const shownDiff = () => {
    const latest = diff.latest
    if (latest === undefined) return undefined
    const file = relativePath(selected(), latest.file) ?? latest.file
    return normalizePath(file) === normalizePath(selectedFile() ?? "") ? latest : undefined
  }

  return (
    <div style="display:flex;flex-direction:column;height:100%;min-height:0;font-size:0.9em">
      <header style="display:flex;flex-direction:column;gap:0.4em;padding:0.75em 0.75em 0.35em">
        <div style="display:flex;align-items:center;gap:0.5em">
          <Show when={branch()}>
            {(name) => (
              <span
                style={`${muted};font-size:0.85em;min-width:0;display:inline-flex;align-items:center;gap:0.3em;overflow:hidden`}
              >
                <span aria-hidden="true" style="display:inline-flex;flex:none">
                  <ctx.ui.Icon name="branch" size="small" />
                </span>
                <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{name()}</span>
              </span>
            )}
          </Show>
          <Show when={source.loading() || statuses.loading}>
            <span style={muted}>{t("panel.loading")}</span>
          </Show>
          <span style="margin-left:auto">
            <ctx.ui.IconButton
              icon="refresh"
              label={t("panel.refresh")}
              size="small"
              variant="ghost"
              onClick={refreshAll}
            />
          </span>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:0.25em">
          <For each={choices()}>
            {(candidate) => (
              <button
                type="button"
                onClick={() => pick(candidate)}
                title={candidate}
                style={`max-width:100%;padding:0.1em 0.5em;border:1px solid rgba(127,127,127,0.4);border-radius:999px;font:inherit;font-size:0.85em;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit;background:${
                  isActive(candidate) ? "rgba(127,127,127,0.22)" : "transparent"
                }`}
              >
                {worktreeLabel(root(), candidate)}
              </button>
            )}
          </For>
        </div>

        <Show when={source.error()}>
          {(error) => (
            <p style="margin:0;color:var(--v2-state-fg-danger, #d05050);font-size:0.85em;display:flex;align-items:center;gap:0.3em;min-width:0">
              <span aria-hidden="true" style="display:inline-flex;flex:none">
                <ctx.ui.Icon name="circle-exclamation" size="small" />
              </span>
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                {t("panel.worktreesError")}: {errorMessage(error())}
              </span>
            </p>
          )}
        </Show>

        <Show when={files().length > 0}>
          <div style="display:flex;align-items:center;gap:0.6em;font-size:0.85em">
            <Show when={summary().added > 0}>
              <span style={`color:${statusColor("added")}`}>
                {summary().added} {statusLetter("added")}
              </span>
            </Show>
            <Show when={summary().modified > 0}>
              <span style={`color:${statusColor("modified")}`}>
                {summary().modified} {statusLetter("modified")}
              </span>
            </Show>
            <Show when={summary().deleted > 0}>
              <span style={`color:${statusColor("deleted")}`}>
                {summary().deleted} {statusLetter("deleted")}
              </span>
            </Show>
            <span style={muted}>
              +{summary().additions} −{summary().deletions}
            </span>
          </div>
        </Show>
      </header>

      <div style="flex:1;min-height:0;overflow:auto;padding:0 0.75em 0.75em">
        <Show when={failed()}>
          <TreeServiceRow
            guides={[]}
            last={false}
            text={`${t("panel.statusError")}: ${errorMessage(statuses.error)} (${t("panel.retry")})`}
            error
            onClick={retryStatuses}
          />
        </Show>
        <Switch>
          <Match when={!failed() && statusResult() === undefined && waiting()}>
            <p style={`margin:0;${muted}`}>{t("panel.loading")}</p>
          </Match>
          <Match when={!failed() && !waiting() && changes().size === 0}>
            <p style={`margin:0;${muted}`}>{t("noChanges")}</p>
          </Match>
        </Switch>
        <GitTree
          session={props.session}
          directory={selected()}
          changes={changes()}
          selected={selectedFile()}
          onSelect={(path) => setSelectedFile(selectedFile() === path ? undefined : path)}
          visible={visible()}
          refresh={refresh() + pollTick()}
        />
      </div>

      <Show when={selectedFile()}>
        {(file) => {
          const change = () => matchChange(changes(), file())
          return (
            <footer class="ow-diff-foot">
              <div class="ow-diff-head">
                <span class="ow-diff-path" title={file()}>
                  {file()}
                </span>
                <Show when={change()}>
                  {(entry) => (
                    <span class="ow-diff-chip" data-status={entry().status}>
                      <span>{statusLetter(entry().status)}</span>
                      <span>+{entry().additions}</span>
                      <span>−{entry().deletions}</span>
                    </span>
                  )}
                </Show>
                <ctx.ui.IconButton
                  icon="close"
                  label={t("panel.closeDiff")}
                  size="small"
                  variant="ghost"
                  onClick={() => setSelectedFile(undefined)}
                />
              </div>
              <Show when={diff.error !== undefined}>
                <p class="ow-diff-error">
                  <span aria-hidden="true" style="display:inline-flex;flex:none">
                    <ctx.ui.Icon name="circle-exclamation" size="small" />
                  </span>
                  <span class="ow-diff-error-text">{errorMessage(diff.error)}</span>
                </p>
              </Show>
              <Show when={shownDiff()}>
                {(entry) => (
                  <pre class="ow-diff">
                    <For each={diffLines(entry().patch)}>
                      {(line) => <span class={`ow-diff-line ow-diff-${line.kind}`}>{line.text}</span>}
                    </For>
                  </pre>
                )}
              </Show>
              <Show when={shownDiff() === undefined && diff.loading}>
                <p class="ow-diff-note">{t("panel.loading")}</p>
              </Show>
              <Show when={shownDiff() === undefined && !diff.loading && diff.error === undefined}>
                <p class="ow-diff-note">{t("panel.diffUnavailable")}</p>
              </Show>
            </footer>
          )
        }}
      </Show>
    </div>
  )
}
