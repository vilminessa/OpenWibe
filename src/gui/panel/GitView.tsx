import type { MountedSession, SessionScreen } from "@opencode/plugin/gui"
import { createKeyed, createLatest, usePanel, usePlugin } from "@opencode/plugin/gui"
import type { Element } from "solid-js"
import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js"
import type { FileChange } from "../git"
import { aggregate, relativePath, statusMap } from "../git"
import { matchWorktree, normalizePath } from "../worktrees"
import { debounced } from "./debounce"
import { GitTree } from "./GitTree"
import { errorMessage, matchChange, normalizeChanges, statusLetter, withCurrentWorktree, worktreeLabel } from "./rows"
import { useWorktrees } from "./use-worktrees"

const muted = "opacity:0.65"

function statusColor(status: FileChange["status"]): string {
  if (status === "added") return "#2e9e5b"
  if (status === "deleted") return "#d05050"
  return "#c98a00"
}

/**
 * The git tab: a worktree selector, the VCS status summary, the file tree with change markers, and the selected
 * file's change. Statuses and directory listings load only while the tab is visible; quick worktree switches are
 * debounced, so only the last choice is requested.
 */
export function GitView(props: { session: MountedSession; screen: SessionScreen }): Element {
  const ctx = usePlugin()
  const panel = usePanel()
  const visible = () => panel.visible()
  const source = useWorktrees(ctx, props.session)
  const choices = createMemo(() => withCurrentWorktree(source.worktrees(), props.session.directory))
  const [picked, setPicked] = createSignal<{ key: string; directory: string }>()
  const selected = createMemo(() => {
    const pick = picked()
    if (pick !== undefined && pick.key === props.session.key) return pick.directory
    return props.session.directory
  })
  const [selectedFile, setSelectedFile] = createSignal<string>()
  const root = () => props.session.project?.worktree ?? props.session.directory
  const activeWorktree = createMemo(() => matchWorktree(selected(), choices()) ?? selected())
  const isActive = (candidate: string) => normalizePath(candidate) === normalizePath(activeWorktree())

  // Requests follow a debounced directory, and only while the tab is visible.
  const directory = debounced(() => (visible() ? selected() : undefined), 120)
  const statuses = createLatest(directory, (target, signal) =>
    ctx.client.vcs.status({ location: { directory: target } }, { signal }),
  )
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
  const synced = new Set<string>()
  createKeyed(
    () => (visible() ? selected() : undefined),
    (target) => {
      const key = normalizePath(target)
      if (synced.has(key)) return
      synced.add(key)
      void props.session.server.data.location.vcs.sync({ directory: target }).catch(() => {
        synced.delete(key)
      })
    },
  )

  const pick = (candidate: string): void => {
    setPicked({ key: props.session.key, directory: candidate })
    setSelectedFile(undefined)
  }

  const diffKey = (): string | undefined => {
    const file = selectedFile()
    if (file === undefined || !visible()) return undefined
    return `${selected()}\n${file}`
  }
  const diff = createLatest(diffKey, async (key, signal) => {
    const separator = key.indexOf("\n")
    const target = key.slice(0, separator)
    const file = key.slice(separator + 1)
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
          <span style="font-weight:600">{ctx.t("panel.git")}</span>
          <Show when={branch()}>{(name) => <span style={`${muted};font-size:0.85em`}>⎇ {name()}</span>}</Show>
          <Show when={source.loading() || statuses.loading}>
            <span style={muted}>{ctx.t("panel.loading")}</span>
          </Show>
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
            <p style="margin:0;color:#c98a00;font-size:0.85em">
              {ctx.t("panel.worktreesError")}: {errorMessage(error())}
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
          <p style="margin:0 0 0.35em;color:#d05050;font-size:0.85em">
            {ctx.t("panel.statusError")}: {errorMessage(statuses.error)}
          </p>
        </Show>
        <Switch
          fallback={
            <GitTree
              session={props.session}
              screen={props.screen}
              directory={selected()}
              changes={changes()}
              selected={selectedFile()}
              onSelect={setSelectedFile}
              visible={visible()}
            />
          }
        >
          <Match when={!failed() && statusResult() === undefined && waiting()}>
            <p style={`margin:0;${muted}`}>{ctx.t("panel.loading")}</p>
          </Match>
          <Match when={!failed() && changes().size === 0}>
            <p style={`margin:0;${muted}`}>{ctx.t("noChanges")}</p>
          </Match>
        </Switch>
      </div>

      <Show when={selectedFile()}>
        {(file) => {
          const change = () => matchChange(changes(), file())
          return (
            <footer style="border-top:1px solid rgba(127,127,127,0.3);padding:0.5em 0.75em;max-height:40%;overflow:auto">
              <div style="display:flex;align-items:center;gap:0.5em">
                <span title={file()} style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                  {file()}
                </span>
                <Show when={change()}>
                  {(entry) => (
                    <span style={`color:${statusColor(entry().status)};font-size:0.8em;flex:none`}>
                      {statusLetter(entry().status)} +{entry().additions} −{entry().deletions}
                    </span>
                  )}
                </Show>
              </div>
              <Show when={diff.error !== undefined}>
                <p style="margin:0.25em 0 0;color:#c98a00;font-size:0.85em">{errorMessage(diff.error)}</p>
              </Show>
              <Show when={shownDiff()}>
                {(entry) => (
                  <pre style="margin:0.35em 0 0;padding:0.35em;background:rgba(127,127,127,0.1);border-radius:4px;font-size:0.8em;white-space:pre-wrap;overflow-wrap:anywhere">
                    {entry().patch}
                  </pre>
                )}
              </Show>
              <Show when={shownDiff() === undefined && diff.loading}>
                <p style={`margin:0.25em 0 0;${muted}`}>{ctx.t("panel.loading")}</p>
              </Show>
              <Show when={shownDiff() === undefined && !diff.loading && diff.error === undefined}>
                <p style={`margin:0.25em 0 0;${muted}`}>{ctx.t("panel.diffUnavailable")}</p>
              </Show>
            </footer>
          )
        }}
      </Show>
    </div>
  )
}
