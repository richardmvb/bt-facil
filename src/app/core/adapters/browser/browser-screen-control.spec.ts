import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_REPORTER } from '../../ports/analytics.port';
import { BrowserFullscreenControl, BrowserScreenWakeLock } from './browser-screen-control';

describe('BrowserScreenWakeLock', () => {
  const report = vi.fn();

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ERROR_REPORTER, useValue: { report } }] });
  });

  afterEach(() => {
    TestBed.inject(BrowserScreenWakeLock).release();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    report.mockReset();
  });

  it('reports an unsupported wake lock without registering a request', async () => {
    vi.stubGlobal('navigator', {});
    await expect(TestBed.inject(BrowserScreenWakeLock).request()).resolves.toBe(false);
  });

  it('releases the wake lock when hidden and reacquires it when visible', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const lock = TestBed.inject(BrowserScreenWakeLock);

    await expect(lock.request()).resolves.toBe(true);
    expect(request).toHaveBeenCalledOnce();
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(release).toHaveBeenCalledOnce();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    lock.release();
    expect(release).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('shares an in-flight request and releases it after it resolves', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    let resolve!: (sentinel: { release: typeof release }) => void;
    const request = vi.fn(
      () =>
        new Promise<{ release: typeof release }>((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal('navigator', { wakeLock: { request } });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const lock = TestBed.inject(BrowserScreenWakeLock);
    const first = lock.request();
    const second = lock.request();
    expect(request).toHaveBeenCalledOnce();
    resolve({ release });
    await Promise.all([first, second]);
    lock.release();
    expect(release).toHaveBeenCalledOnce();
  });

  it('reports a release error', async () => {
    const error = new Error('release failed');
    const release = vi.fn().mockRejectedValue(error);
    vi.stubGlobal('navigator', { wakeLock: { request: () => Promise.resolve({ release }) } });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const lock = TestBed.inject(BrowserScreenWakeLock);
    await lock.request();
    lock.release();
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(error));
  });

  it('propagates an acquisition error to the caller', async () => {
    const error = new Error('request failed');
    vi.stubGlobal('navigator', { wakeLock: { request: () => Promise.reject(error) } });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    await expect(TestBed.inject(BrowserScreenWakeLock).request()).rejects.toBe(error);
  });
});

describe('BrowserFullscreenControl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('checks fullscreen state and delegates entering and exiting', async () => {
    const enter = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('document', {
      documentElement: { requestFullscreen: enter },
      fullscreenElement: null,
      exitFullscreen: exit,
    });
    const fullscreen = TestBed.inject(BrowserFullscreenControl);
    expect(fullscreen.isSupported()).toBe(true);
    expect(fullscreen.isActive()).toBe(false);
    await fullscreen.enter();
    await fullscreen.exit();
    expect(enter).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });
});
