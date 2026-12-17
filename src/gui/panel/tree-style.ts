/**
 * The git tab's tree and diff CSS. Colors are neutral translucent grays on the app's own background, with the
 * change and diff colors matching the panel's inline markers, so the tree reads under both the light and dark theme.
 */
export const TREE_STYLE = `
.ow-tree {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
  /* The view around it is already scaled down: the tree keeps its size instead of compounding the ems. */
  font-size: 1em;
}

.ow-tree-item {
  min-width: 0;
  list-style: none;
}

.ow-tree-row {
  box-sizing: border-box;
  display: flex;
  align-items: stretch;
  gap: 0.35em;
  width: 100%;
  min-width: 0;
  min-height: 22px;
  margin: 0;
  padding: 0 6px 0 2px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
}

.ow-tree-row:hover {
  background: rgba(127, 127, 127, 0.1);
}

.ow-tree-row[data-active="true"] {
  background: rgba(127, 127, 127, 0.2);
}

.ow-tree-row:focus-visible {
  outline: 1px solid rgba(127, 127, 127, 0.55);
  outline-offset: -1px;
}

.ow-tree-row[data-muted="true"] .ow-tree-name {
  color: var(--v2-text-text-muted, currentColor);
}

.ow-tree-gutter {
  display: flex;
  flex: none;
  align-self: stretch;
}

/* A deep tree would let the gutter swallow the name: past a dozen ancestor cells the far guides fold into one
   marked cell, so the row's elbow and its nearest guides stay visible. */
.ow-tree-gutter > .ow-tree-cell:nth-last-child(n + 13) {
  display: none;
}

.ow-tree-gutter:has(> .ow-tree-cell:nth-last-child(13))::before {
  content: "…";
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  align-self: stretch;
  width: 15px;
  opacity: 0.55;
}

.ow-tree-cell {
  position: relative;
  flex: none;
  align-self: stretch;
  width: 15px;
}

.ow-tree-cell-line::before,
.ow-tree-cell-branch::before,
.ow-tree-cell-last::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 7px;
  border-left: 1px solid rgba(127, 127, 127, 0.32);
}

.ow-tree-cell-last::before {
  bottom: 50%;
}

.ow-tree-cell-branch::after,
.ow-tree-cell-last::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 7px;
  width: 8px;
  border-bottom: 1px solid rgba(127, 127, 127, 0.32);
}

.ow-tree-chevron,
.ow-tree-icon {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  align-self: center;
  width: 1.1em;
  height: 1.35em;
}

.ow-tree-chevron {
  font-size: 0.85em;
  opacity: 0.65;
}

.ow-tree-icon {
  font-size: 0.85em;
  opacity: 0.5;
}

.ow-tree-name {
  flex: 0 1 auto;
  align-self: center;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-tree-name-file {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.95em;
}

.ow-tree-name-dir {
  font-weight: 600;
}

.ow-tree-detail {
  flex: 0 1 auto;
  align-self: center;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.85em;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-tree-detail-error {
  color: var(--v2-state-fg-danger, #d05050);
}

/* Rendered only when the row has a status or totals (see TreeRow), so this width never sits empty. */
.ow-tree-change {
  display: inline-flex;
  justify-content: flex-end;
  gap: 0.3em;
  flex: none;
  align-self: center;
  min-width: 6.1em;
  font-size: 0.9em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* A directory's right column shows totals, not one file's change: tighter cells leave its name more room. */
.ow-tree-name-dir ~ .ow-tree-change {
  gap: 0.15em;
  min-width: 0;
}

.ow-tree-name-dir ~ .ow-tree-change .ow-tree-change-count {
  min-width: 1.8em;
}

.ow-tree-name-dir ~ .ow-tree-change .ow-tree-change-total {
  gap: 0.15em;
}

.ow-tree-change-letter {
  width: 1.1em;
  font-weight: 600;
  text-align: center;
}

.ow-tree-change-count {
  min-width: 2.2em;
  text-align: right;
  opacity: 0.85;
}

.ow-tree-change-add {
  color: var(--v2-state-fg-success, #2e9e5b);
}

.ow-tree-change-del {
  color: var(--v2-state-fg-danger, #d05050);
}

.ow-tree-change-total {
  display: inline-flex;
  justify-content: flex-end;
  gap: 0.3em;
  color: var(--v2-text-text-muted, currentColor);
}

/* An animated change counter: the placeholder holds the width, the layers share its cell. */
.ow-delta {
  position: relative;
  display: inline-grid;
  justify-items: end;
  font-variant-numeric: tabular-nums;
}

.ow-delta-placeholder,
.ow-delta-layer {
  grid-area: 1 / 1;
  justify-self: end;
  white-space: nowrap;
}

.ow-delta-placeholder {
  visibility: hidden;
}

.ow-delta-entering {
  animation: ow-delta-in 220ms ease-out;
  transform-origin: center;
}

/* A marker that was absent before: it slides in instead of flashing a changed number. */
.ow-delta-enter {
  animation: ow-delta-appear 260ms ease-out;
  transform-origin: center;
}

.ow-delta-leaving {
  position: absolute;
  top: 0;
  inset-inline-end: 0;
  animation: ow-delta-out 240ms ease-out forwards;
  pointer-events: none;
}

@keyframes ow-delta-out {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(-7px);
  }
}

@keyframes ow-delta-in {
  0% {
    opacity: 0.2;
    transform: scale(0.85);
  }
  60% {
    opacity: 1;
    transform: scale(1.06);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes ow-delta-appear {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.9);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ow-delta-entering,
  .ow-delta-leaving,
  .ow-delta-enter {
    animation: none;
  }

  /* Without its animation the old value would sit on top of the new one until the timer clears it. */
  .ow-delta-leaving {
    display: none;
  }
}

.ow-tree-row-service {
  cursor: default;
  font-size: 0.85em;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-tree-row-service:hover {
  background: transparent;
}

.ow-tree-row-service.ow-tree-error {
  color: var(--v2-state-fg-danger, #d05050);
}

.ow-tree-service-text {
  align-self: center;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ow-diff-foot {
  border-top: 1px solid rgba(127, 127, 127, 0.3);
  padding: 0.5em 0.75em;
  max-height: 40%;
  overflow: auto;
}

.ow-diff-head {
  display: flex;
  align-items: center;
  gap: 0.5em;
  min-width: 0;
}

.ow-diff-path {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92em;
  font-weight: 600;
}

.ow-diff-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  flex: none;
  padding: 0 0.45em;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 999px;
  font-size: 0.78em;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ow-diff-chip[data-status="added"] {
  color: var(--v2-state-fg-success, #2e9e5b);
  border-color: color-mix(in srgb, var(--v2-state-fg-success, #2e9e5b) 50%, transparent);
}

.ow-diff-chip[data-status="modified"] {
  color: var(--v2-state-fg-warning, #c98a00);
  border-color: color-mix(in srgb, var(--v2-state-fg-warning, #c98a00) 50%, transparent);
}

.ow-diff-chip[data-status="deleted"] {
  color: var(--v2-state-fg-danger, #d05050);
  border-color: color-mix(in srgb, var(--v2-state-fg-danger, #d05050) 50%, transparent);
}

.ow-diff {
  margin: 0.4em 0 0;
  border: 1px solid rgba(127, 127, 127, 0.25);
  border-radius: 6px;
  background: rgba(127, 127, 127, 0.06);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.8em;
  font-variant-numeric: tabular-nums;
  line-height: 1.45;
  overflow: auto;
}

.ow-diff-line {
  display: block;
  min-height: 1.45em;
  padding: 0 0.5em;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ow-diff-add {
  color: var(--v2-state-fg-success, #2e9e5b);
  background: color-mix(in srgb, var(--v2-state-fg-success, #2e9e5b) 12%, transparent);
}

.ow-diff-delete {
  color: var(--v2-state-fg-danger, #d05050);
  background: color-mix(in srgb, var(--v2-state-fg-danger, #d05050) 12%, transparent);
}

.ow-diff-hunk {
  color: var(--v2-state-fg-warning, #c98a00);
}

.ow-diff-meta {
  color: var(--v2-text-text-faint, currentColor);
}

.ow-diff-context {
  color: var(--v2-text-text-muted, currentColor);
}

.ow-diff-note {
  margin: 0.25em 0 0;
  font-size: 0.85em;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-diff-error {
  display: flex;
  align-items: center;
  gap: 0.3em;
  min-width: 0;
  margin: 0.25em 0 0;
  color: var(--v2-state-fg-danger, #d05050);
  font-size: 0.85em;
}

.ow-diff-error-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`
