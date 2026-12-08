import { InjectionToken } from '@angular/core';

export interface PageReloader {
  reload(): void;
}

export const PAGE_RELOADER = new InjectionToken<PageReloader>('PageReloader');
