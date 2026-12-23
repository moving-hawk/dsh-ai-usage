/**
 * Minimal deterministic timer fake for unit tests using `setTimeout` /
 * `clearTimeout` without depending on real wall-clock delays.
 */
export interface FakeTimers {
  tick(ms: number): void
  pendingCount(): number
  restore(): void
}

export function installFakeTimers(): FakeTimers {
  const originalSetTimeout = globalThis.setTimeout
  const originalClearTimeout = globalThis.clearTimeout
  let nextId = 1
  let now = 0
  const scheduled = new Map<number, { at: number; fn: () => void }>()

  globalThis.setTimeout = ((fn: () => void, ms = 0) => {
    const id = nextId++
    scheduled.set(id, { at: now + Math.max(0, ms), fn })
    return id as unknown as ReturnType<typeof setTimeout>
  }) as typeof setTimeout
  globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
    scheduled.delete(id as unknown as number)
  }) as typeof clearTimeout

  return {
    tick(ms: number) {
      const target = now + ms
      while (true) {
        let earliestId: number | null = null
        let earliestAt = Infinity
        for (const [id, entry] of scheduled) {
          if (entry.at <= target && entry.at < earliestAt) {
            earliestAt = entry.at
            earliestId = id
          }
        }
        if (earliestId === null) break
        const entry = scheduled.get(earliestId)!
        scheduled.delete(earliestId)
        now = entry.at
        entry.fn()
      }
      now = target
    },
    pendingCount() {
      return scheduled.size
    },
    restore() {
      globalThis.setTimeout = originalSetTimeout
      globalThis.clearTimeout = originalClearTimeout
    },
  }
}
