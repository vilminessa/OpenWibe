import type { Plugin } from "@opencode/plugin/gui"
import type { definition } from "./definition"

import { registerCounter } from "./register-counter"
import { registerPanel } from "./register-panel"

/**
 * The window setup: one call per contribution the plugin makes. Runs synchronously under the plugin's Solid owner.
 */
export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  registerCounter(ctx)
  registerPanel(ctx)
}
