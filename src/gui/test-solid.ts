/// <reference types="bun" />
import { mock } from "bun:test"

/**
 * Points `solid-js` at its client build for the rest of the test process, and returns it.
 *
 * The GUI runs in a window, where solid-js resolves to its client build and effects really run. Bun's resolver
 * picks the server build under the node condition, so a test that needs effects imports the client build and
 * mocks the package before loading the code under test. The specifier is widened to string because the dist
 * entry ships no declarations of its own; the cast gives it the package's types.
 *
 * Call this at the top level of a test file, then import the code under test dynamically: a static import would
 * load solid-js before the mock is in place.
 */
export async function mockSolidClient(): Promise<typeof import("solid-js")> {
  const solid = (await import("solid-js/dist/solid.js" as string)) as typeof import("solid-js")
  mock.module("solid-js", () => solid)
  return solid
}
