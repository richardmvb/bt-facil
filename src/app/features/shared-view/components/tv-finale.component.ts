import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import type { TvChampions, TvIntro } from './tv-view';

/** The two finals scenes with a body of their own: the introduction before the first point and the champions after the last. */
@Component({
  selector: 'app-tv-finale',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-finale.component.css',
  templateUrl: './tv-finale.component.html',
})
export class TvFinaleComponent {
  readonly intro = input<TvIntro | null>(null);
  readonly champions = input<TvChampions | null>(null);
  /** The pieces of confetti: CSS only, each one placed by its number. */
  protected readonly confetti = Array.from({ length: 24 }, (_, index) => index);
}
