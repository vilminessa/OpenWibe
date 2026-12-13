import { Store } from "@opencode/plugin/gui"
import { Schema } from "effect"

/** The floating widget's saved state: where it sits, whether it shows, and which view it shows. */
export const WidgetSchema = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  placed: Schema.Boolean,
  open: Schema.Boolean,
  collapsed: Schema.Boolean,
  tab: Schema.Literals(["git", "agents", "graph"]),
})

/** The saved widget state; `tab` is one of the three views the card switches between. */
export type WidgetState = (typeof WidgetSchema)["Type"]

/** A view of the widget card. */
export type WidgetTab = WidgetState["tab"]

/**
 * One widget state for the whole app: the card docks to the bottom-left until the user drags it, and keeps that
 * place across windows and restarts.
 */
export const widget = Store.global(WidgetSchema, {
  x: 0,
  y: 0,
  placed: false,
  open: true,
  collapsed: false,
  tab: "agents",
})
