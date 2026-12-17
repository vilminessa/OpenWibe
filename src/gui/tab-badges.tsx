import type { Context, ServerRef, SetupContext, ShellTab } from "@opencode/plugin/gui"
import { Slot, Style, usePlugin } from "@opencode/plugin/gui"
import type { JSX } from "solid-js"
import { createEffect, onCleanup, onMount } from "solid-js"
import { useAggregate, type Aggregate } from "./aggregate"
import type { definition } from "./definition"
import { projectSource } from "./project"
import { tabBadgeCount } from "./tab-badge"
import { matchTab } from "./tab-match"
import type { TabCandidate } from "./tab-match"
import { TAB_BADGE_STYLE } from "./tab-style"

/** The fields of a synced session the badges read; a `SessionInfo` satisfies it. */
interface TabSessionInfo {
  projectID?: string
  title?: string
  location?: { directory?: string }
}

/** What one native tab needs to draw its badge: the shell tab key, its title and its project's running subagents. */
interface TabBadgeEntry {
  key: string
  title?: string
  /** Running subagents in the tab's project; zero when its session is not synced, so no badge is drawn. */
  total: number
}

/** The host's session tab strip, as found in the installed app's markup (see tab-strip.tsx). */
const TAB_LIST = "[data-titlebar-tab-list]"

/** The titlebar root that holds the tab strips and the pinned area. */
const TAB_ROOT = 'header[data-slot="titlebar-v2"]'

/** The host's tab containers: the two strips and the pinned area. */
const TAB_CONTAINERS = [
  '[data-slot="titlebar-tabs"]',
  '[data-slot="vertical-tabs"]',
  '[data-component="pinned-area"]',
]

/**
 * Native tab slots. Session slots carry `data-tab-key` (the shell tab key); the strips and the pinned area are
 * listed too, so a slot that loses the attribute (or a pinned tab without one) still falls back to its title.
 */
const TAB_SLOT = [
  "[data-titlebar-tab-slot][data-tab-key]",
  ...TAB_CONTAINERS.map((container) => `${container} [data-titlebar-tab-slot]`),
].join(", ")

/** The tab containers as one selector, for observing them directly. */
const TAB_CONTAINER_LIST = TAB_CONTAINERS.join(", ")

/** Everything a tab mutation can touch: the titlebar, its containers and the strips. */
const TAB_AREA = [TAB_ROOT, TAB_CONTAINER_LIST, TAB_LIST].join(", ")

const TAB_TITLE = "[data-titlebar-tab-title]"
const BADGE = "[data-ow-badge]"

/**
 * Reads the open shell tabs and their project counts. A tab's project comes from its synced session info, so the
 * count is scoped to that project; tabs of one project share one read. A tab whose session is not synced yet keeps
 * its key with a zero count: without the session's project the read would span every project of the server, which
 * is not this tab's count. Any failure (an older server without the jobs API) leaves the tab without a badge rather
 * than breaking the window.
 */
function collectEntries(ctx: Context, tabs: readonly ShellTab[], aggregate: Aggregate): TabBadgeEntry[] {
  const entries: TabBadgeEntry[] = []
  const totals = new Map<string, number>()
  for (const tab of tabs) {
    const session = tab.session
    if (session === undefined) continue
    const server: ServerRef = ctx.servers.get(session.server.id) ?? session.server
    let info: TabSessionInfo | undefined
    try {
      info = server.data.session.get(session.id)
    } catch {
      info = undefined
    }
    if (info === undefined) {
      entries.push({ key: tab.key, total: 0 })
      continue
    }
    const scope = projectSource({
      project: info.projectID === undefined ? undefined : { id: info.projectID, worktree: info.location?.directory },
      directory: info.location?.directory ?? session.location?.directory ?? "",
    })
    let total = 0
    try {
      const cacheKey = `${server.id}\u0000${scope?.id ?? ""}`
      const cached = totals.get(cacheKey)
      if (cached === undefined) {
        total = aggregate.project(scope).total
        totals.set(cacheKey, total)
      } else {
        total = cached
      }
    } catch {
      total = 0
    }
    entries.push({ key: tab.key, title: info.title, total })
  }
  return entries
}

/** Draws, updates or removes a slot's badge. Only the badge element is touched; the tab's content is left alone. */
function setBadge(slot: HTMLElement, total: number | undefined): void {
  const existing = slot.querySelector<HTMLElement>(`:scope > ${BADGE}`)
  if (total === undefined || total <= 0) {
    existing?.remove()
    return
  }
  const text = total > 99 ? "99+" : String(total)
  if (existing !== null) {
    if (existing.textContent !== text) existing.textContent = text
    return
  }
  const badge = document.createElement("span")
  badge.className = "ow-tab-badge"
  badge.dataset.owBadge = "true"
  badge.setAttribute("aria-hidden", "true")
  badge.textContent = text
  slot.appendChild(badge)
}

/**
 * The badge injector, mounted invisibly from a window slot. It observes the titlebar (or, before the titlebar is
 * mounted, the body with a cheap target filter), coalesces every batch into one animation frame, and writes a count
 * badge into each native tab slot. No polling; cleanup disconnects the observers, cancels the frame and removes
 * every badge.
 */
function TabBadges(): JSX.Element {
  const ctx = usePlugin()
  const aggregate = useAggregate()
  let entries: readonly TabBadgeEntry[] = []
  let knownKeys: ReadonlySet<string> = new Set()
  let frame: number | undefined
  let listObserver: MutationObserver | undefined
  let rootObserver: MutationObserver | undefined
  let root: HTMLElement | undefined

  const sync = (): void => {
    try {
      const byKey = new Map(entries.map((entry) => [entry.key, entry]))
      const candidates: TabCandidate[] = entries.map((entry) => ({ id: entry.key, title: entry.title }))
      document.querySelectorAll<HTMLElement>(TAB_SLOT).forEach((slot) => {
        const key = slot.dataset.tabKey
        let entry = key === undefined ? undefined : byKey.get(key)
        // A known key without an entry is a draft: it has nothing to count. An unknown slot falls back to its title.
        let resolved = entry !== undefined || (key !== undefined && knownKeys.has(key))
        if (!resolved) {
          const text = slot.querySelector(TAB_TITLE)?.textContent ?? ""
          const matched = matchTab(text, candidates)
          entry = matched === undefined ? undefined : byKey.get(matched)
          resolved = matched !== undefined
        }
        setBadge(slot, tabBadgeCount(entry, resolved))
      })
    } catch {
      // The host's markup changed under us; the next mutation retries.
    }
  }

  const schedule = (): void => {
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      sync()
    })
  }

  /** Whether a mutation can touch the tab area: a cheap ancestor check of its target and added nodes. */
  const touchesTabs = (record: MutationRecord): boolean => {
    if (record.target instanceof Element && record.target.closest(TAB_AREA) !== null) return true
    for (const node of record.addedNodes) {
      if (node instanceof Element && node.closest(TAB_AREA) !== null) return true
    }
    return false
  }

  /** Whether a mutation added tab markup itself (a titlebar, a strip or a container), so the observers rebind. */
  const addsTabs = (record: MutationRecord): boolean => {
    for (const node of record.addedNodes) {
      if (node instanceof Element && node.matches(TAB_AREA)) return true
    }
    return false
  }

  /**
   * Binds the observers to the narrowest roots the host has: the titlebar once it is mounted, the body otherwise.
   * The tab containers are observed directly too, so the vertical strip and the pinned area are covered even when
   * they sit outside the titlebar.
   */
  const bind = (): void => {
    try {
      rootObserver?.disconnect()
      listObserver?.disconnect()
      root = document.querySelector<HTMLElement>(TAB_ROOT) ?? undefined
      rootObserver ??= new MutationObserver((records) => {
        if (root !== undefined) {
          schedule()
          return
        }
        // Without a titlebar the body is watched: rebind as soon as tab markup is added anywhere.
        if (records.some(addsTabs)) {
          bind()
          schedule()
          return
        }
        if (records.some(touchesTabs)) schedule()
      })
      if (root !== undefined) {
        rootObserver.observe(root, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["data-tab-key"],
        })
      } else {
        rootObserver.observe(document.body, { childList: true, subtree: true })
      }
      listObserver ??= new MutationObserver(() => schedule())
      document.querySelectorAll(TAB_CONTAINER_LIST).forEach((container) => {
        if (root?.contains(container) === true) return
        listObserver?.observe(container, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["data-tab-key"],
        })
      })
    } catch {
      // The host's DOM is not what we expect; the next mutation retries.
    }
  }

  // The effect follows the tabs list, the session store and the job store; each change re-reads the counts.
  createEffect(() => {
    const tabs = ctx.tabs.list()
    entries = collectEntries(ctx, tabs, aggregate)
    knownKeys = new Set(tabs.map((tab) => tab.key))
    schedule()
  })

  onMount(() => {
    bind()
    schedule()
  })

  onCleanup(() => {
    rootObserver?.disconnect()
    listObserver?.disconnect()
    rootObserver = undefined
    listObserver = undefined
    root = undefined
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    document.querySelectorAll(BADGE).forEach((badge) => badge.remove())
  })

  return null
}

/** Registers the badge style and mounts the injector from the window's bottom strip. */
export function registerTabBadges(ctx: SetupContext<typeof definition>): void {
  ctx.add(Style, TAB_BADGE_STYLE)
  ctx.add(Slot, {
    at: "window.bottom",
    order: 200,
    render: () => <TabBadges />,
  })
}
