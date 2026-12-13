/** One row's height in CSS pixels; lane lines span it fully, so neighbouring rows join without a gap. */
export const ROW_HEIGHT = 26

/** One lane's width; a commit's dot sits at the lane's center. */
export const LANE_WIDTH = 14

/** The widest the lane column grows before it scrolls on its own; past it the commit text keeps its room. */
export const MAX_GRAPH_WIDTH = 140

/**
 * The graph tab's CSS. Rows and lanes are plain boxes and SVG lines; colors of lanes come from the palette in
 * `lanes.ts`, while the neutral chrome follows the app's theme through translucent grays.
 */
export const GRAPH_STYLE = `
.ow-graph {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  font-size: 0.9em;
}

.ow-graph-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em;
  padding: 0.75em 0.75em 0.35em;
}

.ow-graph-title {
  font-weight: 600;
}

.ow-graph-switch {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.14);
}

.ow-graph-switch button {
  border: 0;
  border-radius: 999px;
  padding: 1px 9px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85em;
  opacity: 0.7;
  cursor: pointer;
}

.ow-graph-switch button[data-active="true"] {
  background: rgba(127, 127, 127, 0.28);
  opacity: 1;
}

.ow-graph-count {
  font-size: 0.8em;
  opacity: 0.6;
  font-variant-numeric: tabular-nums;
}

.ow-graph-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 0 0.5em 0.75em;
}

.ow-graph-row {
  display: flex;
  align-items: center;
  gap: 0.5em;
  height: ${ROW_HEIGHT}px;
  min-width: 0;
  padding: 0 0.25em;
  border-radius: 5px;
}

.ow-graph-row:hover {
  background: rgba(127, 127, 127, 0.1);
}

.ow-graph-lanes {
  flex: none;
  align-self: stretch;
  max-width: ${MAX_GRAPH_WIDTH}px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}

.ow-graph-lanes::-webkit-scrollbar {
  display: none;
}

.ow-graph-lanes > svg {
  display: block;
}

.ow-graph-info {
  display: flex;
  align-items: baseline;
  gap: 0.5em;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}

.ow-graph-refs {
  display: inline-flex;
  gap: 0.25em;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 45%;
  overflow: hidden;
}

.ow-graph-ref {
  flex: none;
  max-width: 14em;
  padding: 0 0.45em;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.1);
  font-size: 0.75em;
  line-height: 1.6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ow-graph-ref[data-kind="head"] {
  border-color: rgba(46, 158, 91, 0.55);
  color: #2e9e5b;
}

.ow-graph-ref[data-kind="remote"] {
  opacity: 0.7;
}

.ow-graph-ref[data-kind="tag"] {
  border-style: dashed;
}

.ow-graph-subject {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-graph-meta {
  display: inline-flex;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 45%;
  overflow: hidden;
  font-size: 0.8em;
  opacity: 0.55;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.ow-graph-author {
  max-width: 9em;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ow-graph-hash {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.ow-graph-state {
  margin: 0;
  padding: 0.25em 0.75em;
  font-size: 0.85em;
  opacity: 0.65;
}

.ow-graph-state-error {
  color: #c98a00;
  opacity: 0.9;
}

.ow-graph-more {
  margin: 0.5em 0 0;
  padding: 0.25em 0.75em;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85em;
  cursor: pointer;
}

.ow-graph-more:hover {
  background: rgba(127, 127, 127, 0.14);
}
`
