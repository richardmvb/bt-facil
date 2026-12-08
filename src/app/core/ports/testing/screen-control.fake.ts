import type { FullscreenControl, ScreenWakeLock } from '../screen-control.port';

export class FakeScreenWakeLock implements ScreenWakeLock {
  supported = true;
  active = false;
  requests = 0;
  releases = 0;

  request(): Promise<boolean> {
    this.requests++;
    this.active = this.supported;
    return Promise.resolve(this.supported);
  }

  release(): void {
    this.releases++;
    this.active = false;
  }
}

export class FakeFullscreenControl implements FullscreenControl {
  supported = true;
  active = false;

  isSupported(): boolean {
    return this.supported;
  }

  isActive(): boolean {
    return this.active;
  }

  enter(): Promise<void> {
    if (!this.supported) return Promise.reject(new Error('Fullscreen is unavailable.'));
    this.active = true;
    return Promise.resolve();
  }

  exit(): Promise<void> {
    this.active = false;
    return Promise.resolve();
  }
}
