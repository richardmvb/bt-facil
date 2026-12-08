import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { ERROR_REPORTER } from '../core/ports/analytics.port';
import { QR_CODE } from '../core/ports/qr-code.port';

@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (dataUrl()) {
      <figure class="qr-code">
        <img [src]="dataUrl()" [alt]="alt()" />
        <figcaption>{{ caption() }}</figcaption>
      </figure>
    } @else if (failed()) {
      <p role="alert">{{ failureText() }}</p>
    }
  `,
  styleUrl: './qr-code.component.css',
})
export class QrCodeComponent {
  readonly value = input.required<string>();
  readonly alt = input.required<string>();
  readonly caption = input.required<string>();
  readonly failureText = input.required<string>();
  protected readonly dataUrl = signal('');
  protected readonly failed = signal(false);
  private readonly generator = inject(QR_CODE);
  private readonly errors = inject(ERROR_REPORTER);
  private requestId = 0;

  constructor() {
    effect(() => {
      const value = this.value();
      const requestId = ++this.requestId;
      this.dataUrl.set('');
      this.failed.set(false);
      if (!value) return;
      void this.generator
        .toDataUrl(value)
        .then((dataUrl) => {
          if (requestId === this.requestId) this.dataUrl.set(dataUrl);
        })
        .catch((error: unknown) => {
          if (requestId !== this.requestId) return;
          this.failed.set(true);
          this.errors.report(error instanceof Error ? error : String(error));
        });
    });
    inject(DestroyRef).onDestroy(() => {
      this.requestId += 1;
    });
  }
}
