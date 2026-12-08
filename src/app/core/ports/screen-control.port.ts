import { InjectionToken } from '@angular/core';

export interface ScreenWakeLock {
  /** Requests a screen wake lock. False means the browser does not support the API. */
  request(): Promise<boolean>;
  release(): void;
}
export const SCREEN_WAKE_LOCK = new InjectionToken<ScreenWakeLock>('ScreenWakeLock');

export interface FullscreenControl {
  isSupported(): boolean;
  isActive(): boolean;
  enter(): Promise<void>;
  exit(): Promise<void>;
}
export const FULLSCREEN = new InjectionToken<FullscreenControl>('Fullscreen');
