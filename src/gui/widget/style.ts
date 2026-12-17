/** The gap of the docked card and launcher from the window edges; the position clamp shares it. */
export const DOCK_INSET = 12

/**
 * The floating widget's CSS. The card sits on the app's own background token, so it reads under both the light and
 * the dark theme. The backdrop blur is a setting: it re-blurs everything underneath on every drag, resize and
 * content update, which is the expensive part, so it can be turned off (`data-blur="false"`) to keep the card opaque.
 */
export const STYLE = `
.ow-widget {
  position: fixed;
  /* Below the host's popovers and dialogs (z-index 50) so their dropdowns open above the card. */
  z-index: 40;
  display: flex;
  flex-direction: column;
  width: 380px;
  max-width: calc(100vw - ${DOCK_INSET * 2}px);
  max-height: 60vh;
  box-sizing: border-box;
  color: inherit;
  background: var(--v2-background-bg-base, var(--background-base, light-dark(rgba(255, 255, 255, 0.97), rgba(22, 22, 22, 0.97))));
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 12px;
  box-shadow: var(--v2-elevation-floating, 0 8px 24px rgba(0, 0, 0, 0.22));
  font-size: 13px;
  line-height: 1.35;
  overflow: hidden;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.ow-widget * {
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

/* The blur setting: on, the card turns translucent and blurs the app content under it. Off, or with no attribute
   (an older host), the base rule keeps it opaque. */
.ow-widget[data-blur="true"] {
  background: color-mix(
    in srgb,
    var(--v2-background-bg-base, var(--background-base, light-dark(rgba(255, 255, 255, 0.97), rgba(22, 22, 22, 0.97))))
      72%,
    transparent
  );
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
}

.ow-widget.ow-dock {
  left: ${DOCK_INSET}px;
  bottom: ${DOCK_INSET}px;
}

/* The springy landing on an edge: the left/top transition slides the card in while the jelly animation squashes
   it against that edge and lets it oscillate back. Both run off the same class, dropped by the widget when done. */
.ow-widget.ow-widget-snap-left,
.ow-widget.ow-widget-snap-right {
  transition:
    left 240ms cubic-bezier(0.3, 1.6, 0.5, 1),
    top 240ms cubic-bezier(0.3, 1.6, 0.5, 1);
  animation-duration: 480ms;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  animation-fill-mode: both;
}

.ow-widget.ow-widget-snap-left {
  transform-origin: left center;
  animation-name: ow-widget-jelly-left;
}

.ow-widget.ow-widget-snap-right {
  transform-origin: right center;
  animation-name: ow-widget-jelly-right;
}

@keyframes ow-widget-jelly-left {
  0% {
    transform: scale(1);
  }
  25% {
    transform: scaleX(0.95) scaleY(1.045);
  }
  50% {
    transform: scaleX(1.035) scaleY(0.975);
  }
  75% {
    transform: scaleX(0.985) scaleY(1.01);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes ow-widget-jelly-right {
  0% {
    transform: scale(1);
  }
  25% {
    transform: scaleX(0.95) scaleY(1.045);
  }
  50% {
    transform: scaleX(1.035) scaleY(0.975);
  }
  75% {
    transform: scaleX(0.985) scaleY(1.01);
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ow-widget.ow-widget-snap-left,
  .ow-widget.ow-widget-snap-right {
    transition: none;
    animation: none;
  }
}

.ow-widget-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 6px 8px 12px;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.ow-widget-head-dragging {
  cursor: grabbing;
}

.ow-widget-title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

/* The tabs give way first on a narrow card: they shrink and ellipsize while the window buttons stay whole. */
.ow-widget-tabs {
  display: inline-flex;
  flex: 1 1 auto;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  padding: 2px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.14);
}

.ow-widget-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  border: 0;
  border-radius: 999px;
  padding: 2px 9px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 11px;
  opacity: 0.7;
  cursor: pointer;
}

.ow-widget-tab-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The count is what a shrunk tab must keep: the label ellipsizes around it. */
.ow-widget-tab .ow-subagent-badge {
  flex: none;
}

.ow-widget-tab[data-active="true"] {
  background: rgba(127, 127, 127, 0.28);
  opacity: 1;
}

.ow-widget-spacer {
  flex: 0 1 0;
  min-width: 0;
}

/* The header's window buttons never shrink: they wrap whole instead of being clipped. */
.ow-widget-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  margin-left: auto;
}

.ow-widget-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  border-top: 1px solid rgba(127, 127, 127, 0.25);
}

.ow-widget-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 1;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  touch-action: none;
  background: linear-gradient(
    135deg,
    transparent 0 55%,
    rgba(127, 127, 127, 0.55) 55% 65%,
    transparent 65% 74%,
    rgba(127, 127, 127, 0.55) 74% 84%,
    transparent 84%
  );
}

.ow-widget-state {
  margin: 0;
  padding: 12px;
  opacity: 0.65;
}

.ow-widget-launcher {
  position: fixed;
  /* Same layer as the card: below the host's popovers. */
  z-index: 40;
  left: ${DOCK_INSET}px;
  bottom: ${DOCK_INSET}px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border: 1px solid rgba(127, 127, 127, 0.35);
  border-radius: 999px;
  background: var(--v2-background-bg-base, var(--background-base, light-dark(rgba(255, 255, 255, 0.97), rgba(22, 22, 22, 0.97))));
  color: inherit;
  box-shadow: var(--v2-elevation-floating, 0 6px 18px rgba(0, 0, 0, 0.22));
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  pointer-events: auto;
}

.ow-widget-launcher[data-blur="true"] {
  background: color-mix(
    in srgb,
    var(--v2-background-bg-base, var(--background-base, light-dark(rgba(255, 255, 255, 0.97), rgba(22, 22, 22, 0.97))))
      72%,
    transparent
  );
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
}

.ow-widget-launcher:hover {
  background: var(--v2-background-bg-layer-02, var(--background-weak, rgba(127, 127, 127, 0.26)));
}

/* Hovering a blurred pill keeps the glass instead of swapping in the opaque hover token. */
.ow-widget-launcher[data-blur="true"]:hover {
  background: color-mix(
    in srgb,
    var(--v2-background-bg-layer-02, var(--background-weak, rgba(127, 127, 127, 0.26))) 82%,
    transparent
  );
}

.ow-widget-count {
  font-variant-numeric: tabular-nums;
}
`
