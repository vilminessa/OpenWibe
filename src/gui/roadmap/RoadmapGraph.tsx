/**
 * The roadmap as a graph: stages are cards laid out in layers by their dependencies, joined by curved arrows -
 * solid for explicit dependencies, dashed for the sequence inside a phase. A click selects a stage, the same
 * selection the stage list shows.
 */
import type { JSX } from "solid-js"
import { createMemo, createUniqueId, For, Show } from "solid-js"
import type { GraphEdge, GraphOrientation, NodeBox } from "./layout"
import { buildGraph, edgePath, graphSize, NODE_H, NODE_W, nodeBox } from "./layout"
import type { StageActivityMatch } from "./match"
import type { RoadmapStage } from "./model"
import { runningCount } from "./ui"

// The card and gap sizes live with the layout helpers; they stay exported here for the views that size around them.
export { LAYER_GAP, NODE_H, NODE_W, ROW_GAP } from "./layout"

/** Space around the graph inside its SVG. */
const PAD = 12
/** How many characters of a title fit in a card. */
const TITLE_CHARS = 20
/** How many fit beside a running badge. */
const TITLE_CHARS_BADGE = 15

interface PlacedEdge {
  edge: GraphEdge
  from: NodeBox
  to: NodeBox
}

/** Cuts a title to a number of characters, ending it with an ellipsis. */
function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, Math.max(1, limit - 1))}…`
}

/**
 * The graph of a roadmap. Nodes are cards at their layer and row, edges curve between them, and a selected card is
 * outlined; the running badge counts the subagents working on a stage. An empty roadmap renders nothing, as the
 * view around it already says it is empty. The orientation lays the layers left to right or top to bottom.
 */
export function RoadmapGraph(props: {
  stages: readonly RoadmapStage[]
  matches: Map<string, StageActivityMatch>
  selected: string | undefined
  onSelect: (stageID: string) => void
  orientation?: GraphOrientation
  expanded?: boolean
}): JSX.Element {
  // Marker ids are per instance: the widget and the panel can show the same graph in one window.
  const markerPrefix = createUniqueId()
  const orientation = (): GraphOrientation => props.orientation ?? "horizontal"

  const layout = createMemo(() => {
    const graph = buildGraph(props.stages)
    const direction = orientation()
    const places = new Map<string, NodeBox>()
    for (const node of graph.nodes) {
      const box = nodeBox(node, direction)
      places.set(node.stage.id, { ...box, x: box.x + PAD, y: box.y + PAD })
    }
    const edges: PlacedEdge[] = []
    for (const edge of graph.edges) {
      const from = places.get(edge.from)
      const to = places.get(edge.to)
      if (from === undefined || to === undefined) continue
      edges.push({ edge, from, to })
    }
    const size = graphSize(graph, direction)
    const width = graph.nodes.length === 0 ? 0 : size.width + PAD * 2
    const height = graph.nodes.length === 0 ? 0 : size.height + PAD * 2
    return { graph, places, edges, width, height }
  })

  const marker = (kind: GraphEdge["kind"]): string => `url(#${markerPrefix}-${kind})`

  return (
    <Show when={layout().graph.nodes.length > 0}>
      <div
        class={props.expanded === true ? "ow-roadmap-graph-scroll ow-roadmap-graph-expanded" : "ow-roadmap-graph-scroll"}
        data-orientation={orientation()}
      >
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
                d={edgePath(placed.from, placed.to, orientation())}
                marker-end={marker(placed.edge.kind)}
              />
            )}
          </For>
          <For each={layout().graph.nodes}>
            {(node) => {
              const box = (): NodeBox =>
                layout().places.get(node.stage.id) ?? { x: 0, y: 0, width: NODE_W, height: NODE_H }
              const running = (): number => runningCount(props.matches.get(node.stage.id))
              const title = (): string => node.stage.title || node.stage.id
              const select = (): void => props.onSelect(node.stage.id)
              return (
                <g
                  class="ow-roadmap-node"
                  data-status={node.stage.status}
                  data-running={running() > 0 ? "true" : undefined}
                  data-selected={props.selected === node.stage.id ? "true" : undefined}
                  transform={`translate(${box().x} ${box().y})`}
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
                  <rect class="ow-roadmap-node-box" width={box().width} height={box().height} rx={6} />
                  <circle class="ow-roadmap-node-dot" cx={11} cy={box().height / 2} r={3.5} />
                  <text
                    class="ow-roadmap-node-title"
                    x={21}
                    y={box().height / 2}
                    dominant-baseline="central"
                  >
                    {truncate(title(), running() > 0 ? TITLE_CHARS_BADGE : TITLE_CHARS)}
                  </text>
                  <Show when={running() > 0}>
                    <text
                      class="ow-roadmap-node-badge"
                      x={box().width - 8}
                      y={box().height / 2}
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
