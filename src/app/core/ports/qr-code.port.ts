import { InjectionToken } from '@angular/core';

export interface QrCodeGenerator {
  toDataUrl(value: string): Promise<string>;
}

export const QR_CODE = new InjectionToken<QrCodeGenerator>('QrCodeGenerator');
