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

/** The window edge a widget is stuck to. */
export type WidgetSnap = "left" | "right"

/** Where a magnetized widget shows, and the edge it would stick to on release. */
export interface Magnet {
  x: number
  snap: WidgetSnap | undefined
}

/**
 * The x of a widget stuck to an edge: the margin on the left, or the mirrored place on the right. A widget wider
 * than the window stops at the left margin, like `clampPosition` keeps it on screen.
 */
export function snappedX(snap: WidgetSnap, width: number, viewportWidth: number, margin: number): number {
  if (snap === "left") return margin
  return Math.max(margin, viewportWidth - width - margin)
}

/**
 * The y that centers a widget in the window, keeping the margin on both edges. A widget taller than the window
 * stops at the margin, like `clampPosition` keeps it on screen.
 */
export function centeredY(height: number, viewportHeight: number, margin: number): number {
  return Math.min(
    Math.max((viewportHeight - height) / 2, margin),
    Math.max(margin, viewportHeight - height - margin),
  )
}

/**
 * The magnet radius for a window width: a share of the width, clamped so it stays usable in a narrow window and
 * does not swallow the middle of a very wide one.
 */
export function snapThreshold(viewportWidth: number): number {
  return Math.min(180, Math.max(56, Math.round(viewportWidth * 0.12)))
}

/**
 * Pulls a dragged widget toward the nearest edge once its left or right side is within `threshold` of the matching
 * margin: the closer it is, the stronger the pull, and the pull fades to nothing at the edge and at the zone border.
 * Outside the zone the position is left as it is and no edge is reported.
 */
export function magnetX(
  candidateX: number,
  width: number,
  viewportWidth: number,
  margin: number,
  threshold: number,
): Magnet {
  const left = margin
  const right = snappedX("right", width, viewportWidth, margin)
  const leftDistance = Math.abs(candidateX - left)
  const rightDistance = Math.abs(candidateX - right)
  // The nearer edge wins; an exact tie sticks left so the result is always the same.
  const snap: WidgetSnap = leftDistance <= rightDistance ? "left" : "right"
  const distance = Math.min(leftDistance, rightDistance)
  if (distance >= threshold) return { x: candidateX, snap: undefined }
  const target = snap === "left" ? left : right
  const direction = candidateX >= target ? 1 : -1
  // offset = gap * (1 - distance / threshold): with gap the distance still left to the edge, this is the distance
  // minus the pull. The pulled position is target + direction * distance^2 / threshold.
  return { x: target + direction * ((distance * distance) / threshold), snap }
}

/** A pointer position at a moment: CSS pixels and milliseconds from the same clock. */
export interface PointerSample {
  x: number
  time: number
}

/** How many pointer samples the release speed is measured over. */
export const VELOCITY_SAMPLES = 5

/**
 * The horizontal pointer speed in px/ms over the samples: the displacement from the oldest to the newest sample
 * over the time between them. Measuring across the whole window instead of the last pair smooths a jittery
 * release; with fewer than two samples, or no elapsed time, there is no speed to measure.
 */
export function velocityX(samples: readonly PointerSample[]): number {
  if (samples.length < 2) return 0
  const first = samples[0]
  const last = samples[samples.length - 1]
  const elapsed = last.time - first.time
  if (elapsed <= 0) return 0
  return (last.x - first.x) / elapsed
}

/** The release speed, in px/ms, at or above which a throw picks its edge by direction alone. */
export const THROW_VELOCITY = 0.25

/**
 * The edge a throw points at: a release at or above the throw speed sticks to the matching edge whatever the
 * card's position, and below it the release is not a throw and the magnet decides.
 */
export function throwSide(vx: number, threshold: number = THROW_VELOCITY): WidgetSnap | undefined {
  if (vx >= threshold) return "right"
  if (vx <= -threshold) return "left"
  return undefined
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
