export const en = {
  "panel.title": "OpenWibe",
  "command.openPanel": "Open the OpenWibe panel",
  noAgents: "No agents",
  noChanges: "No changes",
  "subagents.running.one": "{{count}} subagent running",
  "subagents.running.other": "{{count}} subagents running",
  "panel.agents": "Agents",
  "panel.git": "Git",
  "panel.loading": "Loading…",
  "panel.noWorktrees": "No worktrees",
  "panel.outside": "Outside worktrees",
  "panel.worktreesError": "Could not load worktrees",
  "panel.statusError": "Could not read the changes",
  "panel.diffUnavailable": "No diff available",
  "panel.retry": "retry",
  "widget.title": "OpenWibe",
  "widget.open": "Open the OpenWibe widget",
  "widget.close": "Close the OpenWibe widget",
  "widget.collapse": "Collapse the OpenWibe widget",
  "widget.expand": "Expand the OpenWibe widget",
  "widget.noSession": "Open a session to see agents and git",
  "widget.loading": "Loading the session screen…",
  "command.toggleWidget": "Toggle the OpenWibe widget",
} as const

/** Every key the English catalog defines; other locales provide the same set. */
export type MessageKey = keyof typeof en
