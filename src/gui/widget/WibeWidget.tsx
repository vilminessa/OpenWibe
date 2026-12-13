import type { MountedSession, Mutable, Persisted } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, Match, on, onCleanup, Show, Switch } from "solid-js"
import { SubagentBadge } from "../components/SubagentBadge"
import { readProjectCounts } from "../counts"
import { t } from "../copy"
import { GraphView } from "../graph/GraphView"
import { AgentsView } from "../panel/AgentsView"
import { GitView } from "../panel/GitView"
import { projectSource } from "../project"
import { RoadmapView } from "../roadmap/RoadmapView"
import type { SettingsState } from "../settings/store"
import { SettingsView } from "../settings/SettingsView"
import type { PointerSample, Size, WidgetSnap } from "./place"
import {
  centeredY,
  clampPosition,
  clampSize,
  magnetX,
  snappedX,
  snapThreshold,
  throwSide,
  VELOCITY_SAMPLES,
  velocityX,
} from "./place"
import type { WidgetState, WidgetTab } from "./store"
import { AUTO_WIDGET_HEIGHT, DEFAULT_WIDGET_WIDTH } from "./store"
import { DOCK_INSET } from "./style"

/** Gap kept between the card and the window edges, matching the docked inset. */
const MARGIN = DOCK_INSET

/** How long the landing class stays: the jelly animation runs 480ms, the position transition is shorter. */
const SNAP_ANIMATION_MS = 500

/** The smallest the card may be resized to: below it the views stop being usable. */
const MIN_WIDTH = 280
const MIN_HEIGHT = 180

/** Where a drag started: the pointer at the press, the card's box then, and its size measured once. */
interface DragOrigin {
  pointer: number
  px: number
  py: number
  x: number
  y: number
  width: number
  height: number
}

/** Where a resize started: the pointer at the press, the card's size then, and the largest size that fits. */
interface ResizeOrigin {
  pointer: number
  px: number
  py: number
  width: number
  height: number
  max: Size
}

/**
 * The floating OpenWibe widget: a draggable card with the agents, git and graph views, and a launcher pill with the
 * running-subagent count while the card is closed. It docks to the bottom-left corner until the user drags it, and
 * keeps its place, view and state in the plugin's global store.
 */
export function WibeWidget(props: {
  widget: Persisted<WidgetState, WidgetState>
  settings: Persisted<SettingsState, SettingsState>
}): JSX.Element {
  const ctx = usePlugin()
  const [element, setElement] = createSignal<HTMLDivElement>()
  const [drag, setDrag] = createSignal<{ x: number; y: number }>()
  const [dragging, setDragging] = createSignal(false)
  // The live size while the handle is dragged; saved to the store on release.
  const [resize, setResize] = createSignal<Size>()
  // The edge whose landing animation is playing, and the window size the snapped place is measured against.
  const [snapAnim, setSnapAnim] = createSignal<WidgetSnap>()
  const [viewport, setViewport] = createSignal({ width: window.innerWidth, height: window.innerHeight })
  let origin: DragOrigin | undefined
  let resizeOrigin: ResizeOrigin | undefined
  let captured: Element | undefined
  let resizeCaptured: Element | undefined
  let moved = false
  let observer: ResizeObserver | undefined
  let frame: number | undefined
  let snapTimer: number | undefined
  // The last pointer samples of the drag: their displacement over time is the speed of the release.
  const samples: PointerSample[] = []

  const rememberPointer = (x: number) => {
    samples.push({ x, time: performance.now() })
    if (samples.length > VELOCITY_SAMPLES) samples.shift()
  }

  const state = () => props.widget.value
  const open = () => state().open
  const collapsed = () => state().collapsed
  const tab = () => state().tab
  const width = () => resize()?.width ?? state().width ?? DEFAULT_WIDGET_WIDTH
  const height = () => resize()?.height ?? state().height ?? AUTO_WIDGET_HEIGHT
  // The blur is on unless the user turned it off: an absent saved value is the default.
  const blur = () => props.settings.value.blur !== false
  const session = (): MountedSession | undefined => ctx.sessions.current()

  // The pill's count covers the whole project, like the titlebar counter; it follows the server's synced data.
  const total = createMemo(() => {
    const current = session()
    return current === undefined ? 0 : readProjectCounts(current.server.data, projectSource(current)).total
  })

  const placed = () => drag() !== undefined || state().placed

  const clearSnapAnim = () => {
    if (snapTimer !== undefined) {
      window.clearTimeout(snapTimer)
      snapTimer = undefined
    }
    setSnapAnim(undefined)
  }

  // The snap class animates the jump to the edge; it is dropped once the transition is over so later moves stay
  // instant. The reduce preference asks for no animation, so the card lands on the edge directly.
  const playSnap = (side: WidgetSnap) => {
    clearSnapAnim()
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    setSnapAnim(side)
    snapTimer = window.setTimeout(() => {
      snapTimer = undefined
      setSnapAnim(undefined)
    }, SNAP_ANIMATION_MS)
  }

  const cardClass = (): string => {
    const base = placed() ? "ow-widget" : "ow-widget ow-dock"
    const side = snapAnim()
    return side === undefined ? base : `${base} ow-widget-snap-${side}`
  }

  // The card's inline geometry: a dragged or stored place, and the live or saved size. A snapped card takes its x
  // from the edge and its current width, so a window or card resize keeps it glued. A saved height of 0 means auto,
  // which keeps the CSS max-height; a real height lifts it so the card can grow past 60vh.
  const cardStyle = (): string => {
    const parts: string[] = []
    const offset = drag()
    if (offset !== undefined) parts.push(`left:${offset.x}px`, `top:${offset.y}px`)
    else if (state().placed) {
      const side = state().snap
      const left = side === undefined ? state().x : snappedX(side, width(), viewport().width, MARGIN)
      parts.push(`left:${left}px`, `top:${state().y}px`)
    }
    parts.push(`width:${width()}px`)
    // Collapsed shows only the header: the saved height belongs to the open card and comes back when it expands.
    if (collapsed()) return parts.join(";")
    const tall = height()
    // A saved height lifts the CSS 60vh cap so the card can grow, but never past the window: a shrunken window
    // must not leave the card's bottom off-screen.
    if (tall > 0) parts.push(`height:${tall}px`, `max-height:calc(100vh - ${MARGIN * 2}px)`)
    return parts.join(";")
  }

  const update = (mutate: (draft: Mutable<WidgetState>) => void) => {
    props.widget.update((draft) => {
      mutate(draft)
    })
  }

  const keepOnScreen = () => {
    if (!state().placed) return
    // Resizing clamps the size itself; moving the card mid-resize would make the handle jump away from the pointer.
    if (resizeOrigin !== undefined || drag() !== undefined) return
    const node = element()
    // The card unmounts while the widget is closed; a stale element has no size to clamp against.
    if (node === undefined || !node.isConnected) return
    const box = node.getBoundingClientRect()
    const side = state().snap
    const next = clampPosition(
      { x: side === undefined ? state().x : snappedX(side, box.width, viewport().width, MARGIN), y: state().y },
      { width: box.width, height: box.height },
      viewport(),
      MARGIN,
    )
    if (next.x === state().x && next.y === state().y) return
    update((draft) => {
      draft.x = next.x
      draft.y = next.y
    })
  }

  // The window size feeds the snapped place and the clamps: both follow it.
  const onWindowResize = () => {
    setViewport({ width: window.innerWidth, height: window.innerHeight })
    keepOnScreen()
  }

  const onMove = (event: PointerEvent) => {
    if (origin === undefined || event.pointerId !== origin.pointer) return
    // A pointerup the window missed (the pointer left the captured surface) would leave the card following it.
    if (event.buttons === 0) {
      endDrag()
      return
    }
    rememberPointer(event.clientX)
    const dx = event.clientX - origin.px
    const dy = event.clientY - origin.py
    if (dx !== 0 || dy !== 0) moved = true
    // The box was measured at the press: the card keeps its size while it is dragged.
    const free = clampPosition(
      { x: origin.x + dx, y: origin.y + dy },
      { width: origin.width, height: origin.height },
      { width: window.innerWidth, height: window.innerHeight },
      MARGIN,
    )
    // Near an edge the card is pulled toward it, so where it shows is where it would land on release.
    const threshold = snapThreshold(window.innerWidth)
    setDrag({ x: magnetX(free.x, origin.width, window.innerWidth, MARGIN, threshold).x, y: free.y })
  }

  const endDrag = () => {
    if (origin === undefined) return
    const start = origin
    origin = undefined
    setDragging(false)
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    window.removeEventListener("blur", endDrag)
    if (captured !== undefined) {
      if (captured.hasPointerCapture(start.pointer)) captured.releasePointerCapture(start.pointer)
      captured = undefined
    }
    const next = drag()
    // A press without movement is a click on the header, not a new place for the card.
    if (!moved || next === undefined) {
      samples.length = 0
      setDrag(undefined)
      return
    }
    // A final sample at the release time: a pause before letting go counts against the throw instead of leaving
    // the speed of the last move standing.
    const last = samples[samples.length - 1]
    if (last !== undefined) rememberPointer(last.x)
    const vx = velocityX(samples)
    samples.length = 0
    // A fast throw picks its edge by direction alone; a slow release falls back to the edge magnet.
    const thrown = throwSide(vx)
    const side =
      thrown ?? magnetX(next.x, start.width, window.innerWidth, MARGIN, snapThreshold(window.innerWidth)).snap
    // A thrown card lands centered vertically; a magnetized one keeps the height it was released at.
    const y = thrown === undefined ? next.y : centeredY(start.height, window.innerHeight, MARGIN)
    // The store is written before the drag is dropped: a card dragged out of the dock must not flash back into it.
    update((draft) => {
      draft.x = side === undefined ? next.x : snappedX(side, start.width, window.innerWidth, MARGIN)
      draft.y = y
      draft.placed = true
      draft.snap = side
    })
    setDrag(undefined)
    if (side !== undefined) playSnap(side)
  }

  const onUp = (event: PointerEvent) => {
    if (origin !== undefined && event.pointerId !== origin.pointer) return
    endDrag()
  }

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || origin !== undefined) return
    const target = event.target
    if (target instanceof Element && target.closest("button, a, input, textarea, select") !== null) return
    const box = element()?.getBoundingClientRect()
    if (box === undefined) return
    // Grabbing the card stops a landing animation: its transition would also lag every drag move.
    clearSnapAnim()
    origin = {
      pointer: event.pointerId,
      px: event.clientX,
      py: event.clientY,
      x: box.left,
      y: box.top,
      width: box.width,
      height: box.height,
    }
    moved = false
    samples.length = 0
    rememberPointer(event.clientX)
    setDrag({ x: box.left, y: box.top })
    setDragging(true)
    const header = event.currentTarget
    if (header instanceof Element) {
      header.setPointerCapture(event.pointerId)
      captured = header
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    window.addEventListener("blur", endDrag)
    event.preventDefault()
  }

  const onResizeMove = (event: PointerEvent) => {
    const start = resizeOrigin
    if (start === undefined || event.pointerId !== start.pointer) return
    // A pointerup the window missed (the pointer left the captured surface) would leave the card following it.
    if (event.buttons === 0) {
      endResize()
      return
    }
    setResize(
      clampSize(
        { width: start.width + event.clientX - start.px, height: start.height + event.clientY - start.py },
        { min: { width: MIN_WIDTH, height: MIN_HEIGHT }, max: start.max },
      ),
    )
  }

  const endResize = () => {
    const start = resizeOrigin
    if (start === undefined) return
    const pointer = start.pointer
    resizeOrigin = undefined
    window.removeEventListener("pointermove", onResizeMove)
    window.removeEventListener("pointerup", onResizeUp)
    window.removeEventListener("pointercancel", onResizeUp)
    window.removeEventListener("blur", endResize)
    if (resizeCaptured !== undefined) {
      if (resizeCaptured.hasPointerCapture(pointer)) resizeCaptured.releasePointerCapture(pointer)
      resizeCaptured = undefined
    }
    const next = resize()
    if (next === undefined) return
    update((draft) => {
      draft.width = next.width
      draft.height = next.height
    })
    // The card may have grown past an edge: pull its place back with its new size.
    keepOnScreen()
  }

  const onResizeUp = (event: PointerEvent) => {
    if (resizeOrigin !== undefined && event.pointerId !== resizeOrigin.pointer) return
    endResize()
  }

  const onResizeDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || resizeOrigin !== undefined) return
    const box = element()?.getBoundingClientRect()
    if (box === undefined) return
    // The live width drives a snapped card's x, so an active landing transition would lag every resize step.
    clearSnapAnim()
    resizeOrigin = {
      pointer: event.pointerId,
      px: event.clientX,
      py: event.clientY,
      width: box.width,
      height: box.height,
      max: {
        // A snapped card is glued to an edge and grows away from it, so the whole width between margins is free.
        width:
          state().snap === undefined ? window.innerWidth - box.left - MARGIN : window.innerWidth - MARGIN * 2,
        // A docked card is anchored at the bottom and grows upward, so its whole height counts, not the space below.
        height: placed() ? window.innerHeight - box.top - MARGIN : window.innerHeight - MARGIN * 2,
      },
    }
    setResize({ width: box.width, height: box.height })
    const handle = event.currentTarget
    if (handle instanceof Element) {
      handle.setPointerCapture(event.pointerId)
      resizeCaptured = handle
    }
    window.addEventListener("pointermove", onResizeMove)
    window.addEventListener("pointerup", onResizeUp)
    window.addEventListener("pointercancel", onResizeUp)
    window.addEventListener("blur", endResize)
    // The handle sits on the card, not the header, but a press there must never start a drag either way.
    event.preventDefault()
    event.stopPropagation()
  }

  // Growing content (a tab switch, an expanded view) can push the card out of the window. A resize burst is folded
  // into one measure per frame, and a closed or collapsed card is skipped: it is not on screen or shows only its
  // header, so there is nothing to clamp.
  const scheduleKeepOnScreen = () => {
    if (!open() || collapsed()) return
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      keepOnScreen()
    })
  }

  const attach = (node: HTMLDivElement) => {
    setElement(node)
    observer?.disconnect()
    observer = new ResizeObserver(scheduleKeepOnScreen)
    observer.observe(node)
    if (frame !== undefined) cancelAnimationFrame(frame)
    // The card is measured after its first paint, so a stored position is clamped with its real size.
    frame = requestAnimationFrame(() => {
      frame = undefined
      keepOnScreen()
    })
  }

  // The card unmounts while the widget is closed: end its observer and pending measure with it, not at the next
  // attach, so the detached node is not kept alive.
  createEffect(() => {
    if (open()) return
    observer?.disconnect()
    observer = undefined
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    setElement(undefined)
  })

  // A stored position follows the card's state and size: a tab switch or an expansion must not leave it off-screen.
  createEffect(
    on(
      () => [state().x, state().y, state().placed, state().snap, collapsed(), tab()] as const,
      () => keepOnScreen(),
    ),
  )

  // The live size stays until the saved one arrives from the store, so the card does not jump back for a frame.
  createEffect(() => {
    const live = resize()
    if (live === undefined) return
    if ((state().width ?? DEFAULT_WIDGET_WIDTH) === live.width && (state().height ?? AUTO_WIDGET_HEIGHT) === live.height) {
      setResize(undefined)
    }
  })

  window.addEventListener("resize", onWindowResize)

  onCleanup(() => {
    window.removeEventListener("resize", onWindowResize)
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    window.removeEventListener("blur", endDrag)
    window.removeEventListener("pointermove", onResizeMove)
    window.removeEventListener("pointerup", onResizeUp)
    window.removeEventListener("pointercancel", onResizeUp)
    window.removeEventListener("blur", endResize)
    observer?.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
    if (snapTimer !== undefined) window.clearTimeout(snapTimer)
  })

  const showTab = (next: WidgetTab) => {
    update((draft) => {
      draft.tab = next
    })
  }

  const toggleCollapsed = () => {
    update((draft) => {
      draft.collapsed = !draft.collapsed
    })
  }

  const close = () => {
    update((draft) => {
      draft.open = false
    })
  }

  const openWidget = () => {
    update((draft) => {
      draft.open = true
    })
  }

  return (
    <>
      <Show when={open()}>
        <div ref={attach} class={cardClass()} style={cardStyle()} data-blur={blur() ? "true" : "false"}>
          <header
            class={dragging() ? "ow-widget-head ow-widget-head-dragging" : "ow-widget-head"}
            onPointerDown={onDown}
          >
            <span class="ow-widget-title">{t("widget.title")}</span>
            <div class="ow-widget-tabs">
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "agents" ? "true" : "false"}
                onClick={() => showTab("agents")}
              >
                <span class="ow-widget-tab-label">{t("panel.agents")}</span>
                <SubagentBadge count={total()} compact />
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "git" ? "true" : "false"}
                onClick={() => showTab("git")}
              >
                <span class="ow-widget-tab-label">{t("panel.git")}</span>
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "graph" ? "true" : "false"}
                onClick={() => showTab("graph")}
              >
                <span class="ow-widget-tab-label">{t("panel.graph")}</span>
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "roadmap" ? "true" : "false"}
                onClick={() => showTab("roadmap")}
              >
                <span class="ow-widget-tab-label">{t("panel.roadmap")}</span>
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "settings" ? "true" : "false"}
                onClick={() => showTab("settings")}
              >
                <span class="ow-widget-tab-label">{t("panel.settings")}</span>
              </button>
            </div>
            <span class="ow-widget-spacer" />
            <span class="ow-widget-actions">
              <ctx.ui.IconButton
                icon={collapsed() ? "expand" : "collapse"}
                label={t(collapsed() ? "widget.expand" : "widget.collapse")}
                size="small"
                variant="ghost"
                onClick={toggleCollapsed}
              />
              <ctx.ui.IconButton
                icon="close"
                label={t("widget.close")}
                size="small"
                variant="ghost"
                onClick={close}
              />
            </span>
          </header>
          <Show when={!collapsed()}>
            <div class="ow-widget-body">
              <Switch fallback={<p class="ow-widget-state">{t("widget.noSession")}</p>}>
                <Match when={tab() === "settings"}>
                  <SettingsView
                    settings={props.settings}
                    widget={props.widget}
                    hostLocale={ctx.locale.locale()}
                    session={session()}
                  />
                </Match>
                <Match when={session()} keyed>
                  {(current) => (
                    <Switch>
                      <Match when={tab() === "git"}>
                        <GitView session={current} />
                      </Match>
                      <Match when={tab() === "graph"}>
                        <GraphView session={current} />
                      </Match>
                      <Match when={tab() === "roadmap"}>
                        <RoadmapView session={current} />
                      </Match>
                      <Match when={tab() === "agents"}>
                        <AgentsView session={current} />
                      </Match>
                    </Switch>
                  )}
                </Match>
              </Switch>
            </div>
            <div class="ow-widget-resize" onPointerDown={onResizeDown} />
          </Show>
        </div>
      </Show>
      <Show when={!open()}>
        <button
          type="button"
          class="ow-widget-launcher"
          data-blur={blur() ? "true" : "false"}
          title={t("widget.open")}
          aria-label={t("widget.open")}
          onClick={openWidget}
        >
          <ctx.ui.Icon name="fork" size="small" />
          <span class="ow-widget-count">{total()}</span>
        </button>
      </Show>
    </>
  )
}
