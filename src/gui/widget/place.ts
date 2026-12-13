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

/** The smallest and largest a resizable widget may get. */
export interface SizeBounds {
  min: Size
  max: Size
}

/**
 * Keeps a widget size between its minimum and the room left in the viewport. The minimum wins when the viewport
 * leaves less room than it: the widget overflows rather than shrinking past what its content needs.
 */
export function clampSize(size: Size, bounds: SizeBounds): Size {
  return {
    width: Math.max(bounds.min.width, Math.min(size.width, bounds.max.width)),
    height: Math.max(bounds.min.height, Math.min(size.height, bounds.max.height)),
  }
}
