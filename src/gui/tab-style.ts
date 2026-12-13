/**
 * The native tab badges' CSS: a tiny count pill pinned to a tab slot's end corner. It draws from `currentColor`
 * with translucent mixes, so it follows the app's light and dark themes without depending on host token names,
 * and it never takes pointer events, so clicks still reach the tab and its close button.
 */
export const TAB_BADGE_STYLE = `
.ow-tab-badge {
  position: absolute;
  top: 2px;
  inset-inline-end: 2px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 13px;
  height: 13px;
  padding: 0 3px;
  border: 1px solid color-mix(in oklab, currentColor 30%, transparent);
  border-radius: 999px;
  background: color-mix(in oklab, currentColor 16%, transparent);
  color: inherit;
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  user-select: none;
  transition: opacity 120ms ease;
}

/* The tab's close button reveals on hover in that same corner, so the count steps aside while it is there. */
[data-titlebar-tab-slot]:hover > .ow-tab-badge {
  opacity: 0;
}

/* Vertical strips are rows: the count sits at the row's end, centered instead of in a corner. */
[data-titlebar-tab-slot][data-orientation="vertical"] > .ow-tab-badge {
  top: 50%;
  transform: translateY(-50%);
}
`
