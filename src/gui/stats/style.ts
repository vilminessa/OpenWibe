/**
 * The stats strip's CSS: a wrapping row of compact counters, and the running-command rows under it. Numbers are
 * tabular so ticking elapsed values keep their width, and every text cell may shrink and ellipsize.
 */
export const STATS_STYLE = `
.ow-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.3em 0.9em;
  min-width: 0;
  font-size: 0.9em;
  font-variant-numeric: tabular-nums;
}

.ow-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3em;
  min-width: 0;
}

.ow-stat-value {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25em;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
}

.ow-stat-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--v2-text-text-muted, currentColor);
  font-size: 1em;
  font-weight: 400;
}

.ow-stats-muted {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-elapsed {
  flex: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
  font-size: 0.9em;
}

.ow-metric {
  flex: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-size: 0.85em;
  font-weight: 400;
  color: var(--v2-text-text-muted, currentColor);
}

.ow-work-row {
  display: flex;
  align-items: baseline;
  gap: 0.4em;
  min-width: 0;
}

.ow-work-command {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
  opacity: 0.85;
}
`
