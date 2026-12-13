/**
 * The roadmap as a graph: stages are cards laid out in layers by their dependencies, joined by curved arrows -
 * solid for explicit dependencies, dashed for the sequence inside a phase. A click selects a stage, the same
 * selection the stage list shows.
 */
import type { JSX } from "solid-js"
import { createMemo, createUniqueId, For, Show } from "solid-js"
import type { GraphEdge } from "./layout"
import { buildGraph } from "./layout"
import type { StageActivityMatch } from "./match"
import type { RoadmapStage } from "./model"
import { runningCount } from "./ui"

/** One stage card's width. */
export const NODE_W = 148
/** One stage card's height. */
export const NODE_H = 32
/** The horizontal gap between two layers. */
export const LAYER_GAP = 48
/** The vertical gap between two rows. */
export const ROW_GAP = 10

/** Space around the graph inside its SVG. */
const PAD = 12
/** How many characters of a title fit in a card. */
const TITLE_CHARS = 20
/** How many fit beside a running badge. */
const TITLE_CHARS_BADGE = 15

interface Point {
  x: number
  y: number
}

interface PlacedEdge {
  edge: GraphEdge
  from: Point
  to: Point
}

/** Cuts a title to a number of characters, ending it with an ellipsis. */
function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, Math.max(1, limit - 1))}…`
}

/** The cubic curve from a parent's right edge to a child's left edge. */
function edgePath(from: Point, to: Point): string {
  const x1 = from.x + NODE_W
  const y1 = from.y + NODE_H / 2
  const x2 = to.x
  const y2 = to.y + NODE_H / 2
  const bend = Math.max(16, Math.abs(x2 - x1) / 2)
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
}

/**
 * The graph of a roadmap. Nodes are cards at their layer and row, edges curve between them, and a selected card is
 * outlined; the running badge counts the subagents working on a stage. An empty roadmap renders nothing, as the
 * view around it already says it is empty.
 */
export function RoadmapGraph(props: {
  stages: readonly RoadmapStage[]
  matches: Map<string, StageActivityMatch>
  selected: string | undefined
  onSelect: (stageID: string) => void
}): JSX.Element {
  // Marker ids are per instance: the widget and the panel can show the same graph in one window.
  const markerPrefix = createUniqueId()

  const layout = createMemo(() => {
    const graph = buildGraph(props.stages)
    const places = new Map<string, Point>()
    for (const node of graph.nodes) {
      places.set(node.stage.id, {
        x: PAD + node.layer * (NODE_W + LAYER_GAP),
        y: PAD + node.row * (NODE_H + ROW_GAP),
      })
    }
    const edges: PlacedEdge[] = []
    for (const edge of graph.edges) {
      const from = places.get(edge.from)
      const to = places.get(edge.to)
      if (from === undefined || to === undefined) continue
      edges.push({ edge, from, to })
    }
    const width = graph.layers === 0 ? 0 : PAD * 2 + graph.layers * NODE_W + (graph.layers - 1) * LAYER_GAP
    const height = graph.rows === 0 ? 0 : PAD * 2 + graph.rows * NODE_H + (graph.rows - 1) * ROW_GAP
    return { graph, places, edges, width, height }
  })

  const marker = (kind: GraphEdge["kind"]): string => `url(#${markerPrefix}-${kind})`

  return (
    <Show when={layout().graph.nodes.length > 0}>
      <div class="ow-roadmap-graph-scroll">
        <svg
          class="ow-roadmap-graph"
          width={layout().width}
          height={layout().height}
          viewBox={`0 0 ${layout().width} ${layout().height}`}
          role="group"
        >
          <defs>
            <For each={["depends", "sequence"] as const}>
              {(kind) => (
                <marker
                  id={`${markerPrefix}-${kind}`}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" class="ow-roadmap-arrow" data-kind={kind} />
                </marker>
              )}
            </For>
          </defs>
          <For each={layout().edges}>
            {(placed) => (
              <path
                class="ow-roadmap-edge"
                data-kind={placed.edge.kind}
                d={edgePath(placed.from, placed.to)}
                marker-end={marker(placed.edge.kind)}
              />
            )}
          </For>
          <For each={layout().graph.nodes}>
            {(node) => {
              const place = (): Point => layout().places.get(node.stage.id) ?? { x: 0, y: 0 }
              const running = (): number => runningCount(props.matches.get(node.stage.id))
              const title = (): string => node.stage.title || node.stage.id
              const select = (): void => props.onSelect(node.stage.id)
              return (
                <g
                  class="ow-roadmap-node"
                  data-status={node.stage.status}
                  data-running={running() > 0 ? "true" : undefined}
                  data-selected={props.selected === node.stage.id ? "true" : undefined}
                  transform={`translate(${place().x} ${place().y})`}
                  role="button"
                  tabindex="0"
                  aria-label={title()}
                  onClick={select}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return
                    event.preventDefault()
                    select()
                  }}
                >
                  <title>{title()}</title>
                  <rect class="ow-roadmap-node-box" width={NODE_W} height={NODE_H} rx={6} />
                  <circle class="ow-roadmap-node-dot" cx={11} cy={NODE_H / 2} r={3.5} />
                  <text class="ow-roadmap-node-title" x={21} y={NODE_H / 2} dominant-baseline="central">
                    {truncate(title(), running() > 0 ? TITLE_CHARS_BADGE : TITLE_CHARS)}
                  </text>
                  <Show when={running() > 0}>
                    <text
                      class="ow-roadmap-node-badge"
                      x={NODE_W - 8}
                      y={NODE_H / 2}
                      text-anchor="end"
                      dominant-baseline="central"
                    >
                      [{running()}]
                    </text>
                  </Show>
                </g>
              )
            }}
          </For>
        </svg>
      </div>
    </Show>
  )
}
