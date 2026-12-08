import { render, screen } from '@testing-library/angular';
import { describe, expect, it, vi } from 'vitest';
import { ERROR_REPORTER } from '../core/ports/analytics.port';
import { QR_CODE } from '../core/ports/qr-code.port';
import { QrCodeComponent } from './qr-code.component';

const inputs = {
  value: 'https://app.test/?live=token',
  alt: 'QR code do link',
  caption: 'Leia o código',
  failureText: 'Não foi possível gerar o QR code.',
};

describe('QrCodeComponent', () => {
  it('renders the generated QR image with its accessible text', async () => {
    await render(QrCodeComponent, {
      componentInputs: inputs,
      providers: [
        { provide: QR_CODE, useValue: { toDataUrl: vi.fn().mockResolvedValue('data:image/png;base64,test') } },
        { provide: ERROR_REPORTER, useValue: { report: vi.fn() } },
      ],
    });

    expect((await screen.findByRole('img', { name: inputs.alt })).getAttribute('src')).toBe(
      'data:image/png;base64,test',
    );
    expect(screen.getByText(inputs.caption)).toBeTruthy();
  });

  it('shows a visible error and reports QR generation failures', async () => {
    const report = vi.fn();
    const failure = new Error('QR unavailable');
    await render(QrCodeComponent, {
      componentInputs: inputs,
      providers: [
        { provide: QR_CODE, useValue: { toDataUrl: vi.fn().mockRejectedValue(failure) } },
        { provide: ERROR_REPORTER, useValue: { report } },
      ],
    });

    expect((await screen.findByRole('alert')).textContent).toContain(inputs.failureText);
    expect(report).toHaveBeenCalledWith(failure);
  });
});
