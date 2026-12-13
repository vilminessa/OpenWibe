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
} as const

/** Every key the English catalog defines; other locales provide the same set. */
export type MessageKey = keyof typeof en
