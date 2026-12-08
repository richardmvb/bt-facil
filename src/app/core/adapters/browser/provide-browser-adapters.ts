import type { Provider } from '@angular/core';
import { APP_CONFIG } from '../../ports/app-config.port';
import { CLOCK } from '../../ports/clock.port';
import { CONNECTIVITY } from '../../ports/connectivity.port';
import { LOCAL_STORE, SESSION_STORE } from '../../ports/key-value-store.port';
import { RANDOM } from '../../ports/random.port';
import { FULLSCREEN, SCREEN_WAKE_LOCK } from '../../ports/screen-control.port';
import { PAGE_RELOADER } from '../../ports/page-reloader.port';
import { QR_CODE } from '../../ports/qr-code.port';
import { BrowserQrCode } from './browser-qr-code';
import { BrowserPageReloader } from './browser-page-reloader';
import { BrowserConnectivity } from './browser-connectivity';
import { BrowserRandom } from './browser-random';
import { BrowserFullscreenControl, BrowserScreenWakeLock } from './browser-screen-control';
import { BrowserLocalStore, BrowserSessionStore } from './browser-stores';
import { readRuntimeConfig } from './runtime-config';
import { SystemClock } from './system-clock';

/** Binds the browser capabilities (storage, time, connection, randomness and runtime config) to the browser. */
export function provideBrowserAdapters(): Provider[] {
  return [
    { provide: LOCAL_STORE, useExisting: BrowserLocalStore },
    { provide: SESSION_STORE, useExisting: BrowserSessionStore },
    { provide: CLOCK, useExisting: SystemClock },
    { provide: CONNECTIVITY, useExisting: BrowserConnectivity },
    { provide: SCREEN_WAKE_LOCK, useExisting: BrowserScreenWakeLock },
    { provide: FULLSCREEN, useExisting: BrowserFullscreenControl },
    { provide: PAGE_RELOADER, useExisting: BrowserPageReloader },
    { provide: QR_CODE, useExisting: BrowserQrCode },
    { provide: RANDOM, useExisting: BrowserRandom },
    { provide: APP_CONFIG, useFactory: readRuntimeConfig },
  ];
}
