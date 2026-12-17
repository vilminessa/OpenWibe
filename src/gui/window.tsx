import type { Plugin } from "@opencode/plugin/gui"
import type { definition } from "./definition"

import { provideAggregate } from "./aggregate"
import { registerCounter } from "./register-counter"
import { registerPanel } from "./register-panel"
import { registerTabBadges } from "./tab-badges"
import { registerWidget } from "./register-widget"

/**
 * The window setup: one call per contribution the plugin makes. Runs synchronously under the plugin's Solid owner.
 */
export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  // The desktop app's server. The aggregate is published once for the window, so its slots share one computation.
  provideAggregate(() => ctx.servers.get("sidecar")?.data)
  registerWidget(ctx)
  registerCounter(ctx)
  registerPanel(ctx)
  registerTabBadges(ctx)
}
