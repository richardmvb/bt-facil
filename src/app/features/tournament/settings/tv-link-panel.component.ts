import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { CLOCK } from '../../../core/ports/clock.port';
import type { TvCode } from '../../../core/ports/tournaments.port';
import { formatTvCode } from '../../../domain/tv-code/tv-code';
import { ButtonComponent } from '@ui/button/button.component';
import { QrCodeComponent } from '../../../shared/qr-code.component';

@Component({
  selector: 'app-tv-link-panel',
  imports: [NgTemplateOutlet, TranslocoDirective, ButtonComponent, QrCodeComponent],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tv-link-panel' },
  templateUrl: './tv-link-panel.component.html',
  styleUrl: './tv-link-panel.component.css',
})
export class TvLinkPanelComponent {
  /** The long TV link: the fallback when a code is not an option. */
  readonly url = input.required<string>();
  /** The short address a TV opens to type its code. Empty for a link that has no code (a shared tournament's invite). */
  readonly entryUrl = input('');
  /** The code on show, or null until the organizer asks for one. */
  readonly code = input<TvCode | null>(null);
  readonly loading = input(false);
  readonly copyRequested = output<void>();
  readonly linkOpened = output<void>();
  readonly codeRequested = output<void>();

  private readonly clock = inject(CLOCK);
  private readonly now = signal(this.clock.now());

  /** The address as it is read out, without `https://`. */
  protected readonly address = computed(() => this.entryUrl().replace(/^https?:\/\//, ''));
  protected readonly digits = computed(() => formatTvCode(this.code()?.code ?? ''));
  private readonly remainingSeconds = computed(() => {
    const code = this.code();
    return code ? Math.max(0, Math.ceil((Date.parse(code.expiresAt) - this.now()) / 1000)) : 0;
  });
  protected readonly expired = computed(() => !!this.code() && this.remainingSeconds() === 0);
  /** Time left as `m:ss`. */
  protected readonly countdown = computed(() => {
    const seconds = this.remainingSeconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  constructor() {
    // Count down only while a code is on show.
    effect((onCleanup) => {
      if (!this.code()) return;
      this.now.set(this.clock.now());
      const timer = setInterval(() => this.now.set(this.clock.now()), 1000);
      onCleanup(() => clearInterval(timer));
    });
  }
}
