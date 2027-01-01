export interface MapLimits {
  // At most this many calls in flight.
  limit: number
  // Asked before each item; once false, no further item starts.
  canStart?: () => boolean
}

// Runs fn over items, keeping input order. The result holds only the items
// that started. Once fn or canStart throws, no further item starts, and the
// first error is thrown when the started items have ended.
export async function mapLimit<T, R>(items: T[], limits: MapLimits, fn: (item: T) => Promise<R>): Promise<R[]> {
  const canStart = limits.canStart ?? (() => true)
  const results = new Array<R>(items.length)
  const errors: unknown[] = []
  let next = 0
  async function worker(): Promise<void> {
    try {
      while (errors.length === 0 && next < items.length && canStart()) {
        const index = next++
        results[index] = await fn(items[index])
      }
    } catch (err) {
      errors.push(err)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limits.limit, items.length) }, worker))
  if (errors.length > 0) throw errors[0]
  return results.slice(0, next)
}
