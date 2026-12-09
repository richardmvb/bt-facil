import { Injectable } from '@angular/core';
import type { QrCodeGenerator } from '../../ports/qr-code.port';

@Injectable({ providedIn: 'root' })
export class BrowserQrCode implements QrCodeGenerator {
  async toDataUrl(value: string): Promise<string> {
    const { default: qrCode } = await import('qrcode');
    return qrCode.toDataURL(value, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
  }
}
