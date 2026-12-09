/** How a promise ended, or `timeout` when it was still pending after the wait. */
export type Settled<T> =
  { status: 'fulfilled'; value: T } | { status: 'rejected'; error: unknown } | { status: 'timeout' };

/**
 * Waits for a promise for at most `ms`. Some TV browsers (Samsung's among them) never settle the promise of a
 * browser API such as `requestFullscreen()` even though it worked, so a screen must not wait for it without a limit.
 * The promise itself is left alone: a late result is ignored and a late rejection does not go unhandled.
 */
export function settleWithin<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ status: 'timeout' }), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ status: 'fulfilled', value });
      },
      (error: unknown) => {
        clearTimeout(timer);
        resolve({ status: 'rejected', error });
      },
    );
  });
}
