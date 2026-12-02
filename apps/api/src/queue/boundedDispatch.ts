/** Finish the current page even if one delivery fails. The caller rotates its
 * cursor and retries missed deliveries on the next sweep using stable job IDs. */
export async function dispatchPage<T>(
  items: readonly T[],
  concurrency: number,
  deliver: (item: T) => Promise<void>
): Promise<void> {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) throw new Error("Invalid dispatch concurrency");
  let cursor = 0;
  const errors: unknown[] = [];
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      try { await deliver(item); } catch (error) { errors.push(error); }
    }
  }));
  if (errors.length) throw new AggregateError(errors, "Some generation jobs could not be dispatched");
}
