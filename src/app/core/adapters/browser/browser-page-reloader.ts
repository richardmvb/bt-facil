import { Injectable } from '@angular/core';
import type { PageReloader } from '../../ports/page-reloader.port';

@Injectable({ providedIn: 'root' })
export class BrowserPageReloader implements PageReloader {
  reload(): void {
    window.location.reload();
  }
}
