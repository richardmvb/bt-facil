import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { URL_STATE } from '../../core/routing/url-state';
import { TvPairing, type TvRedeemResult } from '../../core/tv-pairing';
import { isCompleteTvCode, normalizeTvCode } from '../../domain/tv-code/tv-code';

/** What the screen is doing: waiting for digits, asking the server, leaving for the tournament, or showing why a try failed. */
type EntryStatus = 'typing' | 'checking' | 'opening' | Exclude<TvRedeemResult['status'], 'ok'>;

/**
 * The short `/tv` address: a TV types the 6-digit code the organizer shows and then opens the live tournament in TV
 * mode. It opens it with a full page load of `?live=<token>&tv=1`, so the TV display runs exactly as it does for the
 * long link. A TV that was paired before skips the typing (`TvPairing.savedToken`). Nothing here waits for a browser
 * API that a TV may never answer.
 */
@Component({
  selector: 'app-tv-entry',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-entry.component.css',
  templateUrl: './tv-entry.component.html',
})
export class TvEntryComponent {
  private readonly pairing = inject(TvPairing);
  private readonly urlState = inject(URL_STATE);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  protected readonly code = signal('');
  protected readonly status = signal<EntryStatus>('typing');
  protected readonly complete = computed(() => isCompleteTvCode(this.code()));
  protected readonly failed = computed(() => {
    const status = this.status();
    return status === 'invalid' || status === 'rateLimited' || status === 'unavailable' ? status : null;
  });

  constructor() {
    const saved = this.pairing.savedToken();
    if (saved) {
      this.status.set('opening');
      this.open(saved);
      return;
    }
    afterNextRender(() => this.focusField());
  }

  protected typed(input: HTMLInputElement): void {
    const digits = normalizeTvCode(input.value);
    input.value = digits;
    this.code.set(digits);
    if (this.status() !== 'checking') this.status.set('typing');
    if (this.complete()) void this.submit();
  }

  protected async submit(): Promise<void> {
    if (!this.complete() || this.status() === 'checking' || this.status() === 'opening') return;
    this.status.set('checking');
    const result = await this.pairing.redeem(this.code());
    if (result.status === 'ok') {
      this.status.set('opening');
      this.open(result.readToken);
      return;
    }
    this.status.set(result.status);
    this.code.set('');
    const field = this.field()?.nativeElement;
    if (field) field.value = '';
    this.focusField();
  }

  private open(readToken: string): void {
    this.urlState.openAddress(this.urlState.baseLiveTvUrl(readToken));
  }

  private focusField(): void {
    this.field()?.nativeElement.focus();
  }
}
