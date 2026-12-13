/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import { createRoot } from "solid-js"
import { createSyncRetries } from "./sync-retry"

describe("createSyncRetries", () => {
  test("asks for a retry at most limit times per key", () => {
    createRoot(() => {
      const retries = createSyncRetries(2)
      expect(retries.retry()).toBe(0)
      retries.failed("a")
      expect(retries.retry()).toBe(1)
      retries.failed("a")
      expect(retries.retry()).toBe(2)
      retries.failed("a")
      expect(retries.retry()).toBe(2)
    })
  })

  test("a new key gets its own budget", () => {
    createRoot(() => {
      const retries = createSyncRetries(1)
      retries.failed("a")
      retries.failed("a")
      expect(retries.retry()).toBe(1)
      retries.failed("b")
      expect(retries.retry()).toBe(2)
    })
  })

  test("a success gives the key its budget back", () => {
    createRoot(() => {
      const retries = createSyncRetries(1)
      retries.failed("a")
      retries.failed("a")
      expect(retries.retry()).toBe(1)
      retries.succeeded("a")
      retries.failed("a")
      expect(retries.retry()).toBe(2)
    })
  })

  test("reset forgets the keys outside the current set and keeps the rest", () => {
    createRoot(() => {
      const retries = createSyncRetries(1)
      retries.failed("a")
      retries.failed("a")
      expect(retries.retry()).toBe(1)
      retries.reset(["a", "b"])
      retries.failed("a")
      expect(retries.retry()).toBe(1)
      retries.reset(["b"])
      retries.failed("a")
      expect(retries.retry()).toBe(2)
    })
  })
})
