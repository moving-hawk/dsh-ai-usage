/**
 * Minimal fake `window` / `document` event plumbing shared by client keyboard
 * and pointer regression tests. Tests dispatch events through `dispatch`,
 * which mirrors the browser order (capture then bubble).
 */
export type Listener = (event: Record<string, unknown>) => void

export interface ListenerStore {
  capture: Map<string, Set<Listener>>
  bubble: Map<string, Set<Listener>>
}

export interface FakeBrowser {
  windowListeners: ListenerStore
  documentListeners: ListenerStore
  openMenus: { value: boolean }
  /** Selectors that the fake document reports as currently mounted/open. */
  openSelectors: Set<string>
  dispatch(type: string, event: Record<string, unknown>): void
  restore(): void
}

function createListenerStore(): ListenerStore {
  return { capture: new Map<string, Set<Listener>>(), bubble: new Map<string, Set<Listener>>() }
}

function isCapture(options?: boolean | { capture?: boolean }): boolean {
  return typeof options === 'boolean' ? options : options?.capture === true
}

function addListener(
  store: ListenerStore,
  type: string,
  listener: Listener,
  options?: boolean | { capture?: boolean },
): void {
  const map = isCapture(options) ? store.capture : store.bubble
  const set = map.get(type) ?? new Set<Listener>()
  set.add(listener)
  map.set(type, set)
}

function removeListener(
  store: ListenerStore,
  type: string,
  listener: Listener,
  options?: boolean | { capture?: boolean },
): void {
  const map = isCapture(options) ? store.capture : store.bubble
  map.get(type)?.delete(listener)
}

function runListeners(listeners: Set<Listener> | undefined, event: Record<string, unknown>): void {
  for (const listener of [...(listeners ?? [])]) {
    if (event.propagationStopped === true) break
    listener(event)
  }
}

export function installFakeBrowser(openMenus: { value: boolean } = { value: false }): FakeBrowser {
  const windowListeners = createListenerStore()
  const documentListeners = createListenerStore()
  const openSelectors = new Set<string>()
  const fakeWindow = {
    addEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      addListener(windowListeners, type, listener, options)
    },
    removeEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      removeListener(windowListeners, type, listener, options)
    },
  }
  const fakeDocument = {
    addEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      addListener(documentListeners, type, listener, options)
    },
    removeEventListener: (type: string, listener: Listener, options?: boolean | { capture?: boolean }) => {
      removeListener(documentListeners, type, listener, options)
    },
    querySelector: (selector: string): unknown => {
      if (openMenus.value) return { selector }
      for (const open of openSelectors) {
        if (selector.includes(open)) return { selector }
      }
      return null
    },
  }
  const original = (globalThis as { window?: unknown }).window
  const originalDocument = (globalThis as { document?: unknown }).document
  ;(globalThis as { window?: unknown }).window = fakeWindow
  ;(globalThis as { document?: unknown }).document = fakeDocument
  return {
    windowListeners,
    documentListeners,
    openMenus,
    openSelectors,
    dispatch(type, event) {
      runListeners(windowListeners.capture.get(type), event)
      runListeners(documentListeners.capture.get(type), event)
      runListeners(documentListeners.bubble.get(type), event)
      runListeners(windowListeners.bubble.get(type), event)
    },
    restore() {
      if (original === undefined) delete (globalThis as { window?: unknown }).window
      else (globalThis as { window?: unknown }).window = original
      if (originalDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document?: unknown }).document = originalDocument
    },
  }
}

export function keyEvent(key: string, overrides: Record<string, unknown> = {}) {
  let prevented = 0
  let stopped = 0
  const event: Record<string, unknown> = {
    key,
    target: { tagName: 'DIV', isContentEditable: false },
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault: () => {
      prevented += 1
      event.defaultPrevented = true
    },
    stopPropagation: () => {
      stopped += 1
      event.propagationStopped = true
    },
    ...overrides,
  }
  return { event, prevented: () => prevented, stopped: () => stopped }
}
