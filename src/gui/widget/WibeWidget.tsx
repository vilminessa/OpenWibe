import type { MountedSession, Mutable, Persisted } from "@opencode/plugin/gui"
import { usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, createMemo, createSignal, Match, on, onCleanup, Show, Switch } from "solid-js"
import { SubagentBadge } from "../components/SubagentBadge"
import { readProjectCounts } from "../counts"
import { GraphView } from "../graph/GraphView"
import { AgentsView } from "../panel/AgentsView"
import { GitView } from "../panel/GitView"
import { projectSource } from "../project"
import { clampPosition } from "./place"
import type { WidgetState, WidgetTab } from "./store"
import { DOCK_INSET } from "./style"

/** Gap kept between the card and the window edges, matching the docked inset. */
const MARGIN = DOCK_INSET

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

/**
 * The floating OpenWibe widget: a draggable card with the agents, git and graph views, and a launcher pill with the
 * running-subagent count while the card is closed. It docks to the bottom-left corner until the user drags it, and
 * keeps its place, view and state in the plugin's global store.
 */
export function WibeWidget(props: { widget: Persisted<WidgetState, WidgetState> }): JSX.Element {
  const ctx = usePlugin()
  const [element, setElement] = createSignal<HTMLDivElement>()
  const [drag, setDrag] = createSignal<{ x: number; y: number }>()
  const [dragging, setDragging] = createSignal(false)
  let origin: DragOrigin | undefined
  let captured: Element | undefined
  let moved = false
  let observer: ResizeObserver | undefined
  let frame: number | undefined

  const state = () => props.widget.value
  const open = () => state().open
  const collapsed = () => state().collapsed
  const tab = () => state().tab
  const session = (): MountedSession | undefined => ctx.sessions.current()

  // The pill's count covers the whole project, like the titlebar counter; it follows the server's synced data.
  const total = createMemo(() => {
    const current = session()
    return current === undefined ? 0 : readProjectCounts(current.server.data, projectSource(current)).total
  })

  const placed = () => drag() !== undefined || state().placed

  const position = (): string | undefined => {
    const moved = drag()
    if (moved !== undefined) return `left:${moved.x}px;top:${moved.y}px`
    if (state().placed) return `left:${state().x}px;top:${state().y}px`
    return undefined
  }

  const update = (mutate: (draft: Mutable<WidgetState>) => void) => {
    props.widget.update((draft) => {
      mutate(draft)
    })
  }

  const keepOnScreen = () => {
    if (!state().placed) return
    const node = element()
    // The card unmounts while the widget is closed; a stale element has no size to clamp against.
    if (node === undefined || !node.isConnected) return
    const box = node.getBoundingClientRect()
    const next = clampPosition(
      { x: state().x, y: state().y },
      { width: box.width, height: box.height },
      { width: window.innerWidth, height: window.innerHeight },
      MARGIN,
    )
    if (next.x === state().x && next.y === state().y) return
    update((draft) => {
      draft.x = next.x
      draft.y = next.y
    })
  }

  const onMove = (event: PointerEvent) => {
    if (origin === undefined || event.pointerId !== origin.pointer) return
    // A pointerup the window missed (the pointer left the captured surface) would leave the card following it.
    if (event.buttons === 0) {
      endDrag()
      return
    }
    const dx = event.clientX - origin.px
    const dy = event.clientY - origin.py
    if (dx !== 0 || dy !== 0) moved = true
    // The box was measured at the press: the card keeps its size while it is dragged.
    setDrag(
      clampPosition(
        { x: origin.x + dx, y: origin.y + dy },
        { width: origin.width, height: origin.height },
        { width: window.innerWidth, height: window.innerHeight },
        MARGIN,
      ),
    )
  }

  const endDrag = () => {
    if (origin === undefined) return
    const pointer = origin.pointer
    origin = undefined
    setDragging(false)
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    window.removeEventListener("blur", endDrag)
    if (captured !== undefined) {
      if (captured.hasPointerCapture(pointer)) captured.releasePointerCapture(pointer)
      captured = undefined
    }
    const next = drag()
    setDrag(undefined)
    // A press without movement is a click on the header, not a new place for the card.
    if (!moved || next === undefined) return
    update((draft) => {
      draft.x = next.x
      draft.y = next.y
      draft.placed = true
    })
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

  const attach = (node: HTMLDivElement) => {
    setElement(node)
    observer?.disconnect()
    // Growing content (a tab switch, an expanded view) can push the card out of the window.
    observer = new ResizeObserver(() => keepOnScreen())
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
      () => [state().x, state().y, state().placed, collapsed(), tab()] as const,
      () => keepOnScreen(),
    ),
  )

  window.addEventListener("resize", keepOnScreen)

  onCleanup(() => {
    window.removeEventListener("resize", keepOnScreen)
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerup", onUp)
    window.removeEventListener("pointercancel", onUp)
    window.removeEventListener("blur", endDrag)
    observer?.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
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
        <div ref={attach} class={placed() ? "ow-widget" : "ow-widget ow-dock"} style={position()}>
          <header
            class={dragging() ? "ow-widget-head ow-widget-head-dragging" : "ow-widget-head"}
            onPointerDown={onDown}
          >
            <span class="ow-widget-title">{ctx.t("widget.title")}</span>
            <div class="ow-widget-tabs">
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "agents" ? "true" : "false"}
                onClick={() => showTab("agents")}
              >
                {ctx.t("panel.agents")}
                <SubagentBadge count={total()} compact />
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "git" ? "true" : "false"}
                onClick={() => showTab("git")}
              >
                {ctx.t("panel.git")}
              </button>
              <button
                type="button"
                class="ow-widget-tab"
                data-active={tab() === "graph" ? "true" : "false"}
                onClick={() => showTab("graph")}
              >
                {ctx.t("panel.graph")}
              </button>
            </div>
            <span class="ow-widget-spacer" />
            <ctx.ui.IconButton
              icon={collapsed() ? "expand" : "collapse"}
              label={ctx.t(collapsed() ? "widget.expand" : "widget.collapse")}
              size="small"
              variant="ghost"
              onClick={toggleCollapsed}
            />
            <ctx.ui.IconButton
              icon="close"
              label={ctx.t("widget.close")}
              size="small"
              variant="ghost"
              onClick={close}
            />
          </header>
          <Show when={!collapsed()}>
            <div class="ow-widget-body">
              <Show when={session()} keyed fallback={<p class="ow-widget-state">{ctx.t("widget.noSession")}</p>}>
                {(current) => (
                  <Switch>
                    <Match when={tab() === "git"}>
                      <GitView session={current} />
                    </Match>
                    <Match when={tab() === "graph"}>
                      <GraphView session={current} />
                    </Match>
                    <Match when={tab() === "agents"}>
                      <AgentsView session={current} />
                    </Match>
                  </Switch>
                )}
              </Show>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={!open()}>
        <button
          type="button"
          class="ow-widget-launcher"
          title={ctx.t("widget.open")}
          aria-label={ctx.t("widget.open")}
          onClick={openWidget}
        >
          <ctx.ui.Icon name="fork" size="small" />
          <span class="ow-widget-count">{total()}</span>
        </button>
      </Show>
    </>
  )
}
