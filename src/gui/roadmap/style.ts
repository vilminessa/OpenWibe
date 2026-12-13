/**
 * The roadmap tab's CSS. Colors are neutral translucent grays on the app's own background, with the status accents
 * matching the panel's green, amber and red markers, so the list reads under both the light and dark theme.
 */
export const ROADMAP_STYLE = `
.ow-roadmap {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  font-size: 0.9em;
}

.ow-roadmap-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em;
  padding: 0.75em 0.75em 0.35em;
}

.ow-roadmap-progress {
  display: flex;
  align-items: center;
  gap: 0.5em;
  flex: 1 1 160px;
  min-width: 0;
}

.ow-roadmap-bar {
  flex: 1 1 auto;
  min-width: 60px;
  height: 6px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.22);
  overflow: hidden;
}

.ow-roadmap-bar > span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: #2e9e5b;
  transition: width 160ms ease;
}

@media (prefers-reduced-motion: reduce) {
  .ow-roadmap-bar > span {
    transition: none;
  }
}

.ow-roadmap-progress-label {
  flex: none;
  font-size: 0.85em;
  opacity: 0.7;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.ow-roadmap-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.35em;
  margin-left: auto;
}

.ow-roadmap-view-switch {
  display: inline-flex;
  gap: 2px;
  align-self: flex-start;
  margin: 0 0.75em 0.35em;
  padding: 2px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.14);
}

.ow-roadmap-view-switch button {
  border: 0;
  border-radius: 999px;
  padding: 1px 9px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.82em;
  opacity: 0.7;
  cursor: pointer;
}

.ow-roadmap-view-switch button[data-active="true"] {
  background: rgba(127, 127, 127, 0.28);
  opacity: 1;
}

/* The view bar holds the mode chips and, while the graph is shown, the list toggle at the far end. */
.ow-roadmap-view-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em;
  padding: 0 0.75em 0.35em;
}

.ow-roadmap-view-bar .ow-roadmap-view-switch {
  margin: 0;
}

.ow-roadmap-list-toggle {
  margin-left: auto;
}

/* The graph scrolls both ways: a wide plan keeps its columns, a tall one is capped. */
.ow-roadmap-graph-scroll {
  flex: 0 1 auto;
  min-height: 0;
  max-height: 280px;
  max-width: 100%;
  margin: 0 0.75em 0.5em;
  padding: 0.25em;
  overflow: auto;
  border: 1px solid rgba(127, 127, 127, 0.2);
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.04);
}

/* A vertical graph grows with its layers instead of its rows: it gets a taller cap than the horizontal one. */
.ow-roadmap-graph-scroll[data-orientation="vertical"] {
  max-height: 360px;
}

/* Expanded: the graph pane takes most of the card and scrolls inside, instead of being capped. */
.ow-roadmap-graph-scroll.ow-roadmap-graph-expanded {
  flex: 1 1 auto;
  max-height: none;
  height: 60vh;
  min-height: 240px;
}

.ow-roadmap-graph {
  display: block;
}

/* Edges take the text color, so they read on both themes; a sequence edge is fainter and dashed. */
.ow-roadmap-edge {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  opacity: 0.45;
}

.ow-roadmap-edge[data-kind="sequence"] {
  stroke-dasharray: 3 3;
  opacity: 0.25;
}

.ow-roadmap-arrow {
  fill: currentColor;
  opacity: 0.55;
}

.ow-roadmap-arrow[data-kind="sequence"] {
  opacity: 0.3;
}

.ow-roadmap-node {
  cursor: pointer;
}

.ow-roadmap-node-box {
  fill: rgba(127, 127, 127, 0.06);
  stroke: rgba(127, 127, 127, 0.35);
  stroke-width: 1;
}

.ow-roadmap-node:hover .ow-roadmap-node-box {
  fill: rgba(127, 127, 127, 0.14);
}

.ow-roadmap-node[data-running="true"] .ow-roadmap-node-box {
  stroke: rgba(46, 158, 91, 0.6);
}

.ow-roadmap-node:focus-visible .ow-roadmap-node-box,
.ow-roadmap-node[data-selected="true"] .ow-roadmap-node-box {
  stroke: #4a90d9;
  stroke-width: 2;
}

.ow-roadmap-node-title {
  fill: currentColor;
  font-family: inherit;
  font-size: 11px;
  pointer-events: none;
}

.ow-roadmap-node-badge {
  fill: #2e9e5b;
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.ow-roadmap-node-dot {
  fill: rgba(127, 127, 127, 0.6);
}

.ow-roadmap-node[data-status="in_progress"] .ow-roadmap-node-dot {
  fill: #4a90d9;
}

.ow-roadmap-node[data-status="review"] .ow-roadmap-node-dot {
  fill: #c98a00;
}

.ow-roadmap-node[data-status="blocked"] .ow-roadmap-node-dot {
  fill: #d05050;
}

.ow-roadmap-node[data-status="done"] .ow-roadmap-node-dot {
  fill: #2e9e5b;
}

.ow-roadmap-node[data-status="cancelled"] {
  opacity: 0.55;
}

.ow-roadmap-node[data-status="cancelled"] .ow-roadmap-node-title {
  text-decoration: line-through;
}

.ow-roadmap-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25em;
  padding: 0 0.75em 0.35em;
}

.ow-roadmap-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  padding: 0.1em 0.55em;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.82em;
  cursor: pointer;
}

.ow-roadmap-chip:hover {
  background: rgba(127, 127, 127, 0.1);
}

.ow-roadmap-chip[data-active="true"] {
  background: rgba(127, 127, 127, 0.22);
  border-color: rgba(127, 127, 127, 0.6);
}

.ow-roadmap-chip-count {
  opacity: 0.6;
  font-variant-numeric: tabular-nums;
}

.ow-roadmap-banner {
  display: flex;
  align-items: baseline;
  gap: 0.5em;
  margin: 0 0.75em 0.35em;
  padding: 0.35em 0.5em;
  border-radius: 6px;
  font-size: 0.85em;
}

.ow-roadmap-banner-text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.ow-roadmap-banner > button {
  flex: none;
  padding: 0 0.55em;
  border: 1px solid currentColor;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.9em;
  cursor: pointer;
}

.ow-roadmap-banner-error {
  color: #d05050;
  background: rgba(208, 80, 80, 0.12);
}

.ow-roadmap-banner-warn {
  color: #c98a00;
  background: rgba(201, 138, 0, 0.12);
}

.ow-roadmap-note {
  margin: 0;
  padding: 0 0.75em;
  font-size: 0.85em;
  opacity: 0.65;
}

.ow-roadmap-list {
  display: flex;
  flex-direction: column;
  gap: 0.5em;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 0.25em 0.75em 0.75em;
}

/* A file that could not be parsed or read stays on screen, faded: it is the last good snapshot, not the truth. */
.ow-roadmap-list[data-stale="true"] .ow-roadmap-stage,
.ow-roadmap-list[data-stale="true"] .ow-roadmap-phase {
  opacity: 0.55;
}

.ow-roadmap-empty {
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  padding: 0.75em 0;
}

.ow-roadmap-empty-title {
  margin: 0;
  font-weight: 600;
}

.ow-roadmap-group {
  display: flex;
  flex-direction: column;
  gap: 0.25em;
}

.ow-roadmap-phase {
  margin: 0.35em 0 0;
  font-size: 0.78em;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  opacity: 0.55;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-roadmap-stage {
  display: flex;
  flex-direction: column;
  gap: 0.1em;
  padding: 0.2em 0.4em 0.3em;
  border: 1px solid rgba(127, 127, 127, 0.25);
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.04);
  min-width: 0;
}

/* The stages agents work on: a green edge, like the running badge. */
.ow-roadmap-stage[data-running="true"] {
  border-color: rgba(46, 158, 91, 0.5);
  background: rgba(46, 158, 91, 0.08);
}

/* The stage picked in the graph: the same blue as a selected node. */
.ow-roadmap-stage[data-selected="true"] {
  border-color: rgba(74, 144, 217, 0.55);
  background: rgba(74, 144, 217, 0.07);
}

.ow-roadmap-stage-head {
  display: flex;
  align-items: center;
  gap: 0.35em;
  width: 100%;
  min-width: 0;
  padding: 0.1em 0.2em;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.ow-roadmap-stage-head:hover {
  background: rgba(127, 127, 127, 0.1);
}

.ow-roadmap-stage-head:focus-visible {
  outline: 1px solid rgba(127, 127, 127, 0.55);
  outline-offset: -1px;
}

.ow-roadmap-stage-icon {
  flex: none;
  width: 1.2em;
  text-align: center;
  font-size: 0.9em;
}

.ow-roadmap-stage-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.ow-roadmap-stage-badge {
  flex: none;
  padding: 0 0.35em;
  border-radius: 999px;
  background: rgba(46, 158, 91, 0.18);
  color: #2e9e5b;
  font-size: 0.8em;
  font-variant-numeric: tabular-nums;
}

.ow-roadmap-stage-stale {
  flex: none;
  color: #c98a00;
  font-size: 0.9em;
}

.ow-roadmap-chevron {
  flex: none;
  font-size: 0.8em;
  opacity: 0.6;
}

.ow-roadmap-stage-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25em 0.6em;
  min-width: 0;
  padding: 0 0.2em;
  font-size: 0.8em;
  opacity: 0.75;
}

.ow-roadmap-stage-meta > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-roadmap-stage-status {
  font-weight: 600;
}

.ow-roadmap-session {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  opacity: 0.85;
}

.ow-roadmap-stage[data-status="in_progress"] .ow-roadmap-stage-icon {
  color: #4a90d9;
}

.ow-roadmap-stage[data-status="review"] .ow-roadmap-stage-icon {
  color: #c98a00;
}

.ow-roadmap-stage[data-status="blocked"] .ow-roadmap-stage-icon {
  color: #d05050;
}

.ow-roadmap-stage[data-status="done"] .ow-roadmap-stage-icon {
  color: #2e9e5b;
}

.ow-roadmap-stage[data-status="cancelled"] {
  opacity: 0.6;
}

.ow-roadmap-stage[data-status="cancelled"] .ow-roadmap-stage-title {
  text-decoration: line-through;
}

.ow-roadmap-details {
  display: flex;
  flex-direction: column;
  gap: 0.3em;
  margin-top: 0.15em;
  padding: 0.3em 0.2em 0.1em;
  border-top: 1px dashed rgba(127, 127, 127, 0.25);
}

.ow-roadmap-description {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ow-roadmap-notes {
  margin: 0;
  padding: 0.2em 0.5em;
  border-left: 2px solid rgba(127, 127, 127, 0.35);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  opacity: 0.85;
}

.ow-roadmap-depends {
  margin: 0;
  font-size: 0.85em;
  opacity: 0.7;
  overflow-wrap: anywhere;
}

.ow-roadmap-stage-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3em;
}

.ow-roadmap-action {
  padding: 0.1em 0.55em;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8em;
  cursor: pointer;
}

.ow-roadmap-action:hover:not(:disabled) {
  background: rgba(127, 127, 127, 0.14);
}

.ow-roadmap-action:disabled {
  opacity: 0.45;
  cursor: default;
}

.ow-roadmap-closed-toggle {
  align-self: flex-start;
  padding: 0.1em 0.3em;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.8em;
  opacity: 0.7;
  cursor: pointer;
}

.ow-roadmap-closed-toggle:hover {
  background: rgba(127, 127, 127, 0.1);
  opacity: 1;
}
`
