import { Store } from "@opencode/plugin/gui"
import { Schema } from "effect"

/** The card's width before any resize, and the height that means "as tall as the content". */
export const DEFAULT_WIDGET_WIDTH = 380
export const AUTO_WIDGET_HEIGHT = 0

/**
 * The floating widget's saved state: where it sits, whether it shows, which view it shows, and its size. The size
 * fields are optional so a value saved before resizing existed still parses; the card falls back to the defaults.
 * `snap` pins the card to a window edge: while it is set, x follows the edge and the card's width, not `x`.
 */
export const WidgetSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  placed: Schema.Boolean,
  open: Schema.Boolean,
  collapsed: Schema.Boolean,
  tab: Schema.Literals(["git", "agents", "graph", "roadmap", "settings"]),
  width: Schema.optional(Schema.Number),
  height: Schema.optional(Schema.Number),
  snap: Schema.optional(Schema.Literals(["left", "right"])),
})

/** The saved widget state; `tab` is one of the views the card switches between, `settings` included. */
export type WidgetState = (typeof WidgetSchema)["Type"]

/** A view of the widget card. */
export type WidgetTab = WidgetState["tab"]

/**
 * One widget state for the whole app: the card docks to the bottom-left until the user drags it, and keeps that
 * place and size across windows and restarts.
 */
export const widget = Store.global(WidgetSchema, {
  x: 0,
  y: 0,
  placed: false,
  open: true,
  collapsed: false,
  tab: "agents",
  width: DEFAULT_WIDGET_WIDTH,
  height: AUTO_WIDGET_HEIGHT,
})
