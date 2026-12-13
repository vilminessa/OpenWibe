/**
 * The roadmap tab, shared by the side panel and the floating widget: the stages of `.openwibe/roadmap.json` under the
 * session's project root, with their progress, their running agents and the actions that move them.
 */
import type { MountedSession } from "@opencode/plugin/gui"
import { createKeyed, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { t, plural } from "../copy"
import { readProjectCounts } from "../counts"
import type { FileEvent } from "../panel/GitTree"
import { subscribeFileEventsOf } from "../panel/GitTree"
import { entryPath, errorMessage } from "../panel/rows"
import { projectSource } from "../project"
import { addStage, patchStage } from "./claim"
import type { GraphOrientation } from "./layout"
import type { StageActivityMatch } from "./match"
import { matchStageActivities } from "./match"
import type { RoadmapFile, RoadmapStage, StageStatus } from "./model"
import { emptyRoadmap, parseRoadmap } from "./model"
import { groupByPhase, progressOf, sortStages } from "./progress"
import { RoadmapGraph } from "./RoadmapGraph"
import { canWriteRoadmapFile, isMissingFileError, readRoadmap, writeRoadmap } from "./session"
import { roadmapEvent } from "./source"
import type { StageFilter } from "./ui"
import {
  allActivities,
  elapsedParts,
  filterStages,
  isClosed,
  resetStageOwner,
  runningCount,
  shortSession,
  stageElapsed,
  stageSession,
  STAGE_FILTERS,
} from "./ui"

/** How long a burst of file events waits before the roadmap is read again. */
const RELOAD_MS = 300

/** The glyph of a stage's status in its row. */
function statusGlyph(status: StageStatus): string {
  switch (status) {
    case "in_progress":
      return "▶"
    case "review":
      return "◇"
    case "blocked":
      return "!"
    case "done":
      return "✓"
    case "cancelled":
      return "✕"
    default:
      return "○"
  }
}

/**
 * The roadmap view: reads the roadmap file for the session's project root, follows file events and server restarts,
 * shows the stages grouped by phase with finished ones folded, and writes every action back through the file API.
 */
export function RoadmapView(props: { session: MountedSession }): JSX.Element {
  const ctx = usePlugin()
  const root = () => props.session.project?.worktree ?? props.session.directory
  const canWrite = canWriteRoadmapFile(ctx)

  const [snapshot, setSnapshot] = createSignal<RoadmapFile>()
  const [loading, setLoading] = createSignal(true)
  const [missing, setMissing] = createSignal(false)
  const [readError, setReadError] = createSignal<string>()
  const [parseError, setParseError] = createSignal<string>()
  const [refresh, setRefresh] = createSignal(0)
  const [filter, setFilter] = createSignal<StageFilter>("all")
  const [busy, setBusy] = createSignal(false)
  // The view switch is a preference of this screen only, not of the shared widget state: it resets with the tab.
  const [view, setView] = createSignal<"graph" | "list">("graph")
  // The graph's direction and whether the stage list is unfolded under it; both reset with the tab too.
  const [orientation, setOrientation] = createSignal<GraphOrientation>("horizontal")
  const [listShown, setListShown] = createSignal(true)
  const [graphExpanded, setGraphExpanded] = createSignal(false)
  // One selection for the graph and the list: a node opens the stage's row, a row marks its node.
  const [selectedStage, setSelectedStage] = createSignal<string>()

  const refreshNow = (): void => {
    setRefresh((value) => value + 1)
  }

  // One read per root, refresh or server data store: a restarted server replaces its data, which drops what the old
  // one told us. A new read aborts the one in flight, so a slow reply cannot overwrite a newer file.
  let controller: AbortController | undefined
  let lastData: typeof props.session.server.data | undefined
  createEffect(
    on(
      () => [root(), refresh(), props.session.server.data] as const,
      () => {
        const data = props.session.server.data
        if (lastData !== undefined && lastData !== data) {
          setSnapshot(undefined)
          setMissing(false)
          setReadError(undefined)
          setParseError(undefined)
        }
        lastData = data
        controller?.abort()
        const current = new AbortController()
        controller = current
        setLoading(true)
        void readRoadmap(ctx, root(), current.signal)
          .then(
            (text) => {
              if (current.signal.aborted) return
              setMissing(false)
              setReadError(undefined)
              const parsed = parseRoadmap(text)
              if (parsed.ok) {
                setSnapshot(parsed.roadmap)
                setParseError(undefined)
              } else {
                // The last good snapshot stays on screen, greyed: the broken file is not overwritten.
                setParseError(parsed.error)
              }
            },
            (error: unknown) => {
              if (current.signal.aborted) return
              if (isMissingFileError(error)) {
                setMissing(true)
                setSnapshot(undefined)
                setReadError(undefined)
                setParseError(undefined)
              } else {
                setReadError(errorMessage(error))
              }
            },
          )
          .finally(() => {
            if (!current.signal.aborted) setLoading(false)
          })
      },
    ),
  )
  onCleanup(() => controller?.abort())

  // The roadmap is a file like any other: a server event that names it reloads after the burst, not per event. The
  // subscription follows the server's data store, so a restarted server is listened to again.
  let eventTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    if (eventTimer !== undefined) clearTimeout(eventTimer)
  })
  const onFileEvent = (event: FileEvent): void => {
    const file =
      event.directory !== undefined && event.directory !== "" ? entryPath(event.directory, event.file) : event.file
    if (!roadmapEvent(root(), file)) return
    if (eventTimer !== undefined) clearTimeout(eventTimer)
    eventTimer = setTimeout(() => {
      eventTimer = undefined
      refreshNow()
    }, RELOAD_MS)
  }
  createKeyed(
    () => props.session.server.data,
    (data) => onCleanup(subscribeFileEventsOf(data, onFileEvent)),
  )

  const stages = () => snapshot()?.stages ?? []
  const progress = createMemo(() => progressOf(snapshot() ?? emptyRoadmap()))
  const groups = createMemo(() => groupByPhase(sortStages(filterStages(stages(), filter()))))
  const matches = createMemo(() => {
    const counts = readProjectCounts(props.session.server.data, projectSource(props.session))
    return matchStageActivities(stages(), allActivities(counts))
  })

  const [expanded, setExpanded] = createStore<Record<string, boolean>>({})
  const toggle = (key: string): void => setExpanded(key, (value) => !value)
  const toggleStage = (stage: RoadmapStage): void => {
    setSelectedStage(stage.id)
    toggle(`stage:${stage.id}`)
  }
  const selectStage = (id: string): void => {
    setSelectedStage(id)
    setExpanded(`stage:${id}`, true)
  }
  const stageOpen = (id: string): boolean => expanded[`stage:${id}`] === true
  const closedKey = (phase: string | undefined): string => `${phase ?? ""}\nclosed`

  // A broken or unreadable file keeps its stages visible but cannot be edited: a write would drop what it cannot parse.
  const canEdit = (): boolean => canWrite && readError() === undefined && parseError() === undefined
  const canAdd = (): boolean => canEdit() && !busy() && (snapshot() !== undefined || missing())

  const now = (): string => new Date().toISOString()

  const save = async (roadmap: RoadmapFile): Promise<void> => {
    setBusy(true)
    try {
      await writeRoadmap(ctx, root(), roadmap)
      // The file now holds exactly this roadmap: show it at once, and let the re-read confirm it.
      setSnapshot(roadmap)
      setMissing(false)
      setParseError(undefined)
      setReadError(undefined)
      refreshNow()
    } catch (error) {
      ctx.toast.show({
        title: t("roadmap.writeError"),
        description: errorMessage(error),
        variant: "error",
      })
    } finally {
      setBusy(false)
    }
  }

  const edit = (mutate: (current: RoadmapFile) => RoadmapFile | undefined): void => {
    if (busy()) return
    const current = snapshot() ?? (missing() ? emptyRoadmap() : undefined)
    if (current === undefined) return
    const next = mutate(current)
    if (next === undefined) return
    void save(next)
  }

  const add = async (): Promise<void> => {
    if (!canAdd()) return
    const title = await ctx.dialogs.prompt({ title: t("roadmap.addStage") })
    if (title === undefined) return
    edit((current) => addStage(current, { title, now: now() }).roadmap)
  }

  const accept = (stage: RoadmapStage): void => {
    edit((current) => patchStage(current, stage.id, { status: "done" }, now()))
  }

  const reopen = (stage: RoadmapStage): void => {
    edit((current) => patchStage(current, stage.id, { status: "in_progress" }, now()))
  }

  const resetOwner = (stage: RoadmapStage): void => {
    edit((current) => resetStageOwner(current, stage.id, now()))
  }

  const editNotes = async (stage: RoadmapStage): Promise<void> => {
    if (!canEdit()) return
    const notes = await ctx.dialogs.prompt({
      title: `${t("roadmap.editNotes")}: ${stage.title || stage.id}`,
      value: stage.notes ?? "",
    })
    if (notes === undefined) return
    edit((current) => patchStage(current, stage.id, { notes }, now()))
  }

  const openSession = (id: string): void => {
    ctx.tabs.open({ server: props.session.server.id, id }, { focus: true })
  }

  const count = (candidate: StageFilter): number => filterStages(stages(), candidate).length
  const stale = (): boolean => parseError() !== undefined || readError() !== undefined

  return (
    <div class="ow-roadmap">
      <header class="ow-roadmap-head">
        <div
          class="ow-roadmap-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress().total}
          aria-valuenow={progress().done}
          title={t("roadmap.progress", { done: progress().done, total: progress().total })}
        >
          <div class="ow-roadmap-bar">
            <span style={`width:${Math.round(progress().ratio * 100)}%`} />
          </div>
          <span class="ow-roadmap-progress-label">
            {t("roadmap.progress", { done: progress().done, total: progress().total })}
          </span>
        </div>
        <div class="ow-roadmap-actions">
          <ctx.ui.IconButton
            icon="refresh"
            label={t("roadmap.refresh")}
            size="small"
            variant="ghost"
            onClick={refreshNow}
          />
          <ctx.ui.Button
            icon="plus"
            size="small"
            variant="neutral"
            disabled={!canAdd()}
            busy={busy()}
            onClick={() => void add()}
          >
            {t("roadmap.addStage")}
          </ctx.ui.Button>
        </div>
      </header>

      <div class="ow-roadmap-view-bar">
        <div class="ow-roadmap-view-switch">
          <button
            type="button"
            data-active={view() === "graph" && orientation() === "horizontal" ? "true" : "false"}
            aria-pressed={view() === "graph" && orientation() === "horizontal"}
            onClick={() => {
              setOrientation("horizontal")
              setView("graph")
            }}
          >
            {t("roadmap.view.graph")}
          </button>
          <button
            type="button"
            data-active={view() === "graph" && orientation() === "vertical" ? "true" : "false"}
            aria-pressed={view() === "graph" && orientation() === "vertical"}
            onClick={() => {
              setOrientation("vertical")
              setView("graph")
            }}
          >
            {t("roadmap.view.vertical")}
          </button>
          <button
            type="button"
            data-active={view() === "list" ? "true" : "false"}
            aria-pressed={view() === "list"}
            onClick={() => {
              setView("list")
              setListShown(true)
            }}
          >
            {t("roadmap.view.list")}
          </button>
        </div>
        <Show when={view() === "graph"}>
          <button
            type="button"
            class="ow-roadmap-chip ow-roadmap-list-toggle"
            aria-pressed={graphExpanded()}
            onClick={() => setGraphExpanded((shown) => !shown)}
          >
            {graphExpanded() ? t("roadmap.collapse") : t("roadmap.expand")}
          </button>
          <button
            type="button"
            class="ow-roadmap-chip"
            aria-pressed={!listShown()}
            onClick={() => setListShown((shown) => !shown)}
          >
            {listShown() ? t("roadmap.hideList") : t("roadmap.showList")}
          </button>
        </Show>
      </div>

      <Show when={view() === "graph"}>
        <RoadmapGraph
          stages={stages()}
          matches={matches()}
          selected={selectedStage()}
          onSelect={selectStage}
          orientation={orientation()}
          expanded={graphExpanded() || !listShown()}
        />
      </Show>

      <Show when={listShown()}>
        <div class="ow-roadmap-filters">
          <For each={STAGE_FILTERS}>
            {(candidate) => (
              <button
                type="button"
                class="ow-roadmap-chip"
                data-active={filter() === candidate ? "true" : "false"}
                onClick={() => setFilter(candidate)}
              >
                {t(`roadmap.filter.${candidate}`)}
                <span class="ow-roadmap-chip-count">{count(candidate)}</span>
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={readError()}>
        {(error) => (
          <div class="ow-roadmap-banner ow-roadmap-banner-error">
            <span class="ow-roadmap-banner-text">
              {t("roadmap.error")}: {error()}
            </span>
            <button type="button" onClick={refreshNow}>
              {t("roadmap.retry")}
            </button>
          </div>
        )}
      </Show>
      <Show when={parseError()}>
        {(error) => (
          <div class="ow-roadmap-banner ow-roadmap-banner-warn">
            <span class="ow-roadmap-banner-text">
              {t("roadmap.parseError")}: {error()}
            </span>
            <button type="button" onClick={refreshNow}>
              {t("roadmap.retry")}
            </button>
          </div>
        )}
      </Show>
      <Show when={!canWrite}>
        <p class="ow-roadmap-note">{t("roadmap.readOnly")}</p>
      </Show>

      <Show when={listShown()}>
        <div class="ow-roadmap-list" data-stale={stale() ? "true" : undefined}>
          <Show when={loading() && snapshot() === undefined && !missing()}>
            <p class="ow-roadmap-note">{t("roadmap.loading")}</p>
          </Show>
          <Show when={missing() && !loading()}>
            <div class="ow-roadmap-empty">
              <p class="ow-roadmap-empty-title">{t("roadmap.empty")}</p>
              <p class="ow-roadmap-note">{t("roadmap.emptyHint")}</p>
            </div>
          </Show>
          <Show when={snapshot() !== undefined && groups().length === 0 && !missing()}>
            <p class="ow-roadmap-note">{t("roadmap.noStages")}</p>
          </Show>
          <For each={groups()}>
            {(group) => {
              const open = () => group.stages.filter((stage) => !isClosed(stage))
              const closed = () => group.stages.filter(isClosed)
              return (
                <section class="ow-roadmap-group">
                  <Show when={group.phase}>
                    {(phase) => <h3 class="ow-roadmap-phase">{phase()}</h3>}
                  </Show>
                  <For each={open()}>
                    {(stage) => (
                      <StageRow
                        stage={stage}
                        match={matches().get(stage.id)}
                        open={stageOpen(stage.id)}
                        selected={selectedStage() === stage.id}
                        editable={canEdit()}
                        onToggle={() => toggleStage(stage)}
                        onOpenSession={openSession}
                        onAccept={() => accept(stage)}
                        onReopen={() => reopen(stage)}
                        onResetOwner={() => resetOwner(stage)}
                        onEditNotes={() => void editNotes(stage)}
                      />
                    )}
                  </For>
                  <Show when={closed().length > 0}>
                    <button type="button" class="ow-roadmap-closed-toggle" onClick={() => toggle(closedKey(group.phase))}>
                      {expanded[closedKey(group.phase)] === true ? "▾ " : "▸ "}
                      {expanded[closedKey(group.phase)] === true ? t("roadmap.hideClosed") : t("roadmap.showClosed")} (
                      {closed().length})
                    </button>
                    <Show when={expanded[closedKey(group.phase)] === true}>
                      <For each={closed()}>
                        {(stage) => (
                          <StageRow
                            stage={stage}
                            match={matches().get(stage.id)}
                            open={stageOpen(stage.id)}
                            selected={selectedStage() === stage.id}
                            editable={canEdit()}
                            onToggle={() => toggleStage(stage)}
                            onOpenSession={openSession}
                            onAccept={() => accept(stage)}
                            onReopen={() => reopen(stage)}
                            onResetOwner={() => resetOwner(stage)}
                            onEditNotes={() => void editNotes(stage)}
                          />
                        )}
                      </For>
                    </Show>
                  </Show>
                </section>
              )
            }}
          </For>
        </div>
      </Show>
    </div>
  )
}

/** One stage: its status, title and running badge, a meta line, and its details and actions when expanded. */
function StageRow(props: {
  stage: RoadmapStage
  match: StageActivityMatch | undefined
  open: boolean
  selected: boolean
  editable: boolean
  onToggle: () => void
  onOpenSession: (id: string) => void
  onAccept: () => void
  onReopen: () => void
  onResetOwner: () => void
  onEditNotes: () => void
}): JSX.Element {
  const at = Date.now()
  const running = () => runningCount(props.match)
  const session = () => stageSession(props.stage, props.match)
  const agent = () => props.stage.owner?.agent ?? props.match?.running[0]?.agent
  const elapsed = () => {
    const ms = stageElapsed(props.stage, at)
    return ms === undefined ? undefined : elapsedParts(ms)
  }
  const readOnlyTitle = () => (props.editable ? undefined : t("roadmap.readOnly"))
  return (
    <article
      class="ow-roadmap-stage"
      data-status={props.stage.status}
      data-running={running() > 0 ? "true" : undefined}
      data-selected={props.selected ? "true" : undefined}
    >
      <button type="button" class="ow-roadmap-stage-head" title={props.stage.title} onClick={props.onToggle}>
        <span class="ow-roadmap-stage-icon" aria-hidden="true">
          {statusGlyph(props.stage.status)}
        </span>
        <span class="ow-roadmap-stage-title">{props.stage.title || props.stage.id}</span>
        <Show when={running() > 0}>
          <span class="ow-roadmap-stage-badge" title={plural("roadmap.running", running())}>
            [{running()}]
          </span>
        </Show>
        <Show when={props.match?.stale === true}>
          <span class="ow-roadmap-stage-stale" title={t("roadmap.stale")}>
            ⚠
          </span>
        </Show>
        <span class="ow-roadmap-chevron" aria-hidden="true">
          {props.open ? "▾" : "▸"}
        </span>
      </button>
      <div class="ow-roadmap-stage-meta">
        <span class="ow-roadmap-stage-status">{t(`roadmap.status.${props.stage.status}`)}</span>
        <Show when={agent()}>
          {(name) => (
            <span>
              {t("roadmap.owner")}: {name()}
            </span>
          )}
        </Show>
        <Show when={session()}>
          {(id) => (
            <span class="ow-roadmap-session" title={id()}>
              {shortSession(id())}
            </span>
          )}
        </Show>
        <Show when={elapsed()}>
          {(parts) => (
            <span>
              {parts().value}
              {t("duration.separator")}
              {t(`duration.${parts().unit}`)}
            </span>
          )}
        </Show>
      </div>
      <Show when={props.open}>
        <div class="ow-roadmap-details">
          <Show when={props.stage.description}>
            {(description) => <p class="ow-roadmap-description">{description()}</p>}
          </Show>
          <Show when={props.stage.notes}>
            {(notes) => <p class="ow-roadmap-notes">{notes()}</p>}
          </Show>
          <Show when={props.stage.dependsOn !== undefined && props.stage.dependsOn.length > 0}>
            <p class="ow-roadmap-depends">
              {t("roadmap.dependsOn")}: {props.stage.dependsOn?.join(", ")}
            </p>
          </Show>
          <div class="ow-roadmap-stage-actions">
            <Show when={session()}>
              {(id) => (
                <button type="button" class="ow-roadmap-action" onClick={() => props.onOpenSession(id())}>
                  {t("roadmap.openSession")}
                </button>
              )}
            </Show>
            <Show when={props.stage.status === "review"}>
              <button
                type="button"
                class="ow-roadmap-action"
                disabled={!props.editable}
                title={readOnlyTitle()}
                onClick={props.onAccept}
              >
                {t("roadmap.accept")}
              </button>
            </Show>
            <Show when={props.stage.status === "done"}>
              <button
                type="button"
                class="ow-roadmap-action"
                disabled={!props.editable}
                title={readOnlyTitle()}
                onClick={props.onReopen}
              >
                {t("roadmap.reopen")}
              </button>
            </Show>
            <Show when={props.stage.owner !== undefined}>
              <button
                type="button"
                class="ow-roadmap-action"
                disabled={!props.editable}
                title={readOnlyTitle()}
                onClick={props.onResetOwner}
              >
                {t("roadmap.resetOwner")}
              </button>
            </Show>
            <button
              type="button"
              class="ow-roadmap-action"
              disabled={!props.editable}
              title={readOnlyTitle()}
              onClick={props.onEditNotes}
            >
              {t("roadmap.editNotes")}
            </button>
          </div>
        </div>
      </Show>
    </article>
  )
}
