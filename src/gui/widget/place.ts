/** A point in the window, the top-left corner of the widget. */
export interface Point {
  x: number
  y: number
}

/** The widget's size, in CSS pixels. */
export interface Size {
  width: number
  height: number
}

/** The window's inner size, in CSS pixels. */
export interface Viewport {
  width: number
  height: number
}

/**
 * Keeps a widget position inside the viewport, with a margin on every edge. A widget larger than the viewport stops
 * at the margin instead of going negative.
 */
export function clampPosition(position: Point, size: Size, viewport: Viewport, margin: number): Point {
  return {
    x: Math.min(Math.max(position.x, margin), Math.max(margin, viewport.width - size.width - margin)),
    y: Math.min(Math.max(position.y, margin), Math.max(margin, viewport.height - size.height - margin)),
  }
}
