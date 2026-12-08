import { inject, Injectable } from '@angular/core';
import { ERROR_REPORTER } from '../../ports/analytics.port';
import type { FullscreenControl, ScreenWakeLock } from '../../ports/screen-control.port';

@Injectable({ providedIn: 'root' })
export class BrowserScreenWakeLock implements ScreenWakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private requested = false;
  private acquiring: Promise<void> | null = null;
  private readonly errors = inject(ERROR_REPORTER);

  private readonly visibilityChanged = (): void => {
    if (document.hidden) {
      const sentinel = this.sentinel;
      this.sentinel = null;
      if (sentinel) void sentinel.release().catch((error: unknown) => this.report(error));
    } else if (this.requested && !this.sentinel) {
      void this.acquire().catch((error: unknown) => this.report(error));
    }
  };

  async request(): Promise<boolean> {
    if (!('wakeLock' in navigator)) return false;
    this.requested = true;
    document.addEventListener('visibilitychange', this.visibilityChanged);
    await this.acquire();
    return true;
  }

  release(): void {
    this.requested = false;
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) void sentinel.release().catch((error: unknown) => this.report(error));
  }

  private async acquire(): Promise<void> {
    if (!('wakeLock' in navigator) || document.hidden) return;
    if (this.acquiring) return this.acquiring;
    this.acquiring = navigator.wakeLock.request('screen').then((sentinel) => {
      this.sentinel = sentinel;
    });
    try {
      await this.acquiring;
    } finally {
      this.acquiring = null;
    }
  }

  private report(error: unknown): void {
    this.errors.report(error instanceof Error ? error : String(error));
  }
}

@Injectable({ providedIn: 'root' })
export class BrowserFullscreenControl implements FullscreenControl {
  isSupported(): boolean {
    return typeof document.documentElement.requestFullscreen === 'function';
  }

  isActive(): boolean {
    return document.fullscreenElement !== null;
  }

  enter(): Promise<void> {
    return document.documentElement.requestFullscreen();
  }

  exit(): Promise<void> {
    return document.exitFullscreen();
  }
}
