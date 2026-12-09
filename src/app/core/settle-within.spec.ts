import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settleWithin } from './settle-within';

describe('settleWithin', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('returns the value of a promise that settles in time', async () => {
    await expect(settleWithin(Promise.resolve(7), 1000)).resolves.toEqual({ status: 'fulfilled', value: 7 });
  });

  it('returns the error of a promise that rejects in time', async () => {
    const error = new Error('no');
    await expect(settleWithin(Promise.reject(error), 1000)).resolves.toEqual({ status: 'rejected', error });
  });

  it('gives up on a promise that never settles', async () => {
    const result = settleWithin(new Promise<void>(() => undefined), 1500);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(result).resolves.toEqual({ status: 'timeout' });
  });

  it('ignores a rejection that arrives after the wait', async () => {
    let fail: (reason: unknown) => void = () => undefined;
    const late = new Promise<void>((_resolve, reject) => (fail = reject));
    const result = settleWithin(late, 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toEqual({ status: 'timeout' });
    fail(new Error('late'));
    await vi.advanceTimersByTimeAsync(10);
  });
});
