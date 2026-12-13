/// <reference types="bun" />
import { describe, expect, test } from "bun:test"
import type { Accessor, Setter } from "solid-js"
import { mockSolidClient } from "../test-solid"

const solid = await mockSolidClient()

const { debounced } = await import("./debounce")

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** A live root with a debounced source, kept open so the test can change it and later dispose it. */
function setup(ms: number): {
  value: Accessor<string | undefined>
  setSource: Setter<string | undefined>
  dispose: () => void
} {
  let value!: Accessor<string | undefined>
  let setSource!: Setter<string | undefined>
  let dispose!: () => void
  solid.createRoot((root) => {
    dispose = root
    const [source, set] = solid.createSignal<string | undefined>("a")
    setSource = set
    value = debounced(source, ms)
  })
  return { value, setSource, dispose }
}

describe("debounced", () => {
  test("follows the source only after the delay", async () => {
    const { value, setSource, dispose } = setup(10)
    expect(value()).toBeUndefined()
    setSource("b")
    expect(value()).toBeUndefined()
    await wait(40)
    expect(value()).toBe("b")
    dispose()
  })

  test("a quick switch cancels the pending value's timer", async () => {
    const { value, setSource, dispose } = setup(20)
    setSource("b")
    await wait(5)
    setSource("c")
    await wait(10)
    expect(value()).toBeUndefined()
    await wait(40)
    expect(value()).toBe("c")
    dispose()
  })

  test("undefined clears the result at once", async () => {
    const { value, setSource, dispose } = setup(10)
    setSource("b")
    await wait(40)
    expect(value()).toBe("b")
    setSource(undefined)
    expect(value()).toBeUndefined()
    dispose()
  })

  test("disposing the owner clears a pending timer", async () => {
    const { value, setSource, dispose } = setup(20)
    setSource("b")
    dispose()
    await wait(40)
    expect(value()).toBeUndefined()
  })
})
