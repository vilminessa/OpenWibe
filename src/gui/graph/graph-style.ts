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
  flex-direction: column;
  gap: 0.35em;
  padding: 0.75em 0.75em 0.35em;
}

.ow-graph-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em;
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
  color: var(--v2-text-text-muted, currentColor);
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
  flex: 0 3 auto;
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
  font-size: 0.85em;
  line-height: 1.6;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ow-graph-ref[data-kind="head"] {
  border-color: color-mix(in srgb, var(--v2-state-fg-success, #2e9e5b) 55%, transparent);
  color: var(--v2-state-fg-success, #2e9e5b);
}

.ow-graph-ref[data-kind="remote"] {
  opacity: 0.7;
}

.ow-graph-ref[data-kind="tag"] {
  border-style: dashed;
}

/* The subject keeps its room: refs and meta give way first on a narrow card. */
.ow-graph-subject {
  flex: 1 1 auto;
  min-width: 6em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-graph-meta {
  display: inline-flex;
  flex: 0 3 auto;
  min-width: 0;
  max-width: 45%;
  overflow: hidden;
  font-size: 0.85em;
  color: var(--v2-text-text-muted, currentColor);
  white-space: nowrap;
}

.ow-graph-time {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ow-graph-author {
  max-width: 9em;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ow-graph-hash {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.ow-graph-state {
  margin: 0;
  padding: 0.25em 0.75em;
  font-size: 0.85em;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-graph-state-error {
  display: flex;
  align-items: center;
  gap: 0.3em;
  min-width: 0;
  color: var(--v2-state-fg-danger, #d05050);
}

.ow-graph-state-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

/* The push view: remote chips, the local-only filter, the freshness line and its legend. */

.ow-graph-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25em;
  min-width: 0;
}

.ow-graph-chip {
  border: 1px solid rgba(127, 127, 127, 0.3);
  border-radius: 999px;
  padding: 0 0.55em;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8em;
  line-height: 1.7;
  max-width: 9em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.ow-graph-chip:hover {
  background: rgba(127, 127, 127, 0.14);
}

.ow-graph-chip[data-active="true"] {
  border-color: rgba(127, 127, 127, 0.6);
  background: rgba(127, 127, 127, 0.24);
}

.ow-graph-chip-note {
  border-style: dashed;
  opacity: 0.7;
  cursor: default;
}

.ow-graph-chip-note:hover {
  background: transparent;
}

.ow-graph-freshness {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35em 0.5em;
  min-width: 0;
  font-size: 0.8em;
  opacity: 0.75;
}

.ow-graph-freshness-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.ow-graph-fetch {
  flex: none;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 999px;
  padding: 0 0.6em;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.9em;
  line-height: 1.6;
  cursor: pointer;
}

.ow-graph-fetch:hover:not(:disabled) {
  background: rgba(127, 127, 127, 0.14);
}

.ow-graph-fetch:disabled {
  opacity: 0.5;
  cursor: default;
}

.ow-graph-legend {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  font-size: 0.75em;
  color: var(--v2-text-text-muted, currentColor);
  white-space: nowrap;
}

.ow-graph-legend-symbol {
  line-height: 1;
}

.ow-graph-fetch-error {
  display: flex;
  align-items: center;
  gap: 0.5em;
  min-width: 0;
  margin: 0;
  font-size: 0.8em;
  color: var(--v2-state-fg-danger, #d05050);
}

.ow-graph-fetch-error .ow-graph-state-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-graph-fetch-error button {
  flex: none;
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

/* The per-commit push marker and the ahead/behind counters of a branch ref. */

.ow-graph-push {
  display: inline-flex;
  flex: none;
  align-self: center;
  align-items: center;
}

.ow-graph-push svg {
  display: block;
}

.ow-graph-push[data-pushed="false"] {
  opacity: 0.85;
}

.ow-graph-track {
  display: inline-flex;
  gap: 0.25em;
  margin-left: 0.35em;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.ow-graph-count-local {
  margin-left: 0.2em;
}

/* Text for assistive technology only: the svg and arrow glyphs stay decorative. */

.ow-graph-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
`
