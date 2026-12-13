/**
 * JSX types for the window bundle.
 *
 * solid-js 2 keeps its JSX namespace in the renderer package (`@solidjs/web`), which the desktop host provides at
 * runtime and does not ship to plugins. Contributions render host-owned elements, so this declares the runtime
 * module with an open element surface instead of the renderer's full DOM catalog.
 */
declare module "solid-js/jsx-runtime" {
  export namespace JSX {
    type Element = import("solid-js").Element
    interface ElementChildrenAttribute {
      children: {}
    }
    interface IntrinsicElements {
      [element: string]: {
        children?: Element
        class?: string
        style?: string
        title?: string
        [attribute: string]: unknown
      }
    }
  }
}
