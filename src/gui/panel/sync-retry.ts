import { createSignal } from "solid-js"

/** How many times a failed sync is retried before it waits for its dependency to change again. */
export const SYNC_RETRIES = 2

/**
 * Bounded retries for keyed syncs. `failed` records one failure of a key and bumps `retry`; a keyed source that
 * includes `retry()` in its key runs again for the same key, and a key is retried at most `limit` times, so a
 * permanently failing sync cannot loop. `succeeded` forgets a key's failures and `reset` forgets the keys outside a
 * set, so the attempts map only holds the keys that still need a budget. Call it in a component or under a root.
 */
export function createSyncRetries(limit: number = SYNC_RETRIES): {
  retry: () => number
  failed: (key: string) => void
  succeeded: (key: string) => void
  reset: (keys: Iterable<string>) => void
} {
  const [retry, setRetry] = createSignal(0)
  const attempts = new Map<string, number>()
  return {
    retry,
    failed: (key) => {
      const count = (attempts.get(key) ?? 0) + 1
      attempts.set(key, count)
      if (count <= limit) setRetry((value) => value + 1)
    },
    succeeded: (key) => {
      attempts.delete(key)
    },
    reset: (keys) => {
      const current = new Set(keys)
      for (const key of attempts.keys()) if (!current.has(key)) attempts.delete(key)
    },
  }
}
