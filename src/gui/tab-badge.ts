/** What a native tab's badge can count: a matched entry's running subagents. */
export interface TabBadgeCountEntry {
  total: number
}

/**
 * The count a native tab's badge draws, or nothing when no badge belongs on it. `entry` is the badge entry matched
 * to the tab, if any; `resolved` says whether the tab is known at all (its shell key is open, or its title matched
 * one). A known tab without an entry is a draft with nothing running, so it counts zero; an unresolved tab (a slot
 * of an unknown session) gets no badge instead of a count borrowed from another project.
 */
export function tabBadgeCount(entry: TabBadgeCountEntry | undefined, resolved: boolean): number | undefined {
  if (!resolved) return undefined
  return entry === undefined ? 0 : entry.total
}
