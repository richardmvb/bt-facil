import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/** What a mock shows: one per landing section. */
export type LandingMockKind = 'ranking' | 'explain' | 'share' | 'offline' | 'projection' | 'finals' | 'tv';

/** The athletes of the ranking mock, in the order it ends in. Names carry no accents so they need no translation. */
const RANKING_ROWS = [
  { name: 'Diego', wins: 3 },
  { name: 'Carla', wins: 3 },
  { name: 'Ana', wins: 2 },
  { name: 'Fabio', wins: 2 },
  { name: 'Bruno', wins: 1 },
  { name: 'Gabi', wins: 1 },
] as const;

/** The athletes the mocks name. They carry no accents, so they need no translation, and the template has no raw text. */
const NAMES = {
  ana: 'Ana',
  bruno: 'Bruno',
  carla: 'Carla',
  diego: 'Diego',
  elisa: 'Elisa',
  fabio: 'Fabio',
  gabi: 'Gabi',
  hugo: 'Hugo',
} as const;

/** The code the TV mock types, one box per digit. */
const TV_CODE = ['4', '8', '2', '9', '1', '5'] as const;

/** Chance (%) of finishing 1st to 8th in the projection mock. */
const FINISH_ODDS = [20, 16, 15, 14, 11, 10, 8, 5] as const;

/**
 * A small drawing of the app, in plain HTML and CSS, that plays once when it scrolls into view. It is decorative
 * (`aria-hidden`): the section's own text says what it shows. The stylesheet draws the finished picture and animates
 * from an earlier state, so with reduced motion, or before the script runs, a visitor sees the finished picture.
 */
@Component({
  selector: 'app-landing-mock',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing-mock.component.html',
  styleUrl: './landing-mock.component.css',
  host: { 'aria-hidden': 'true', '[class.is-playing]': 'playing()' },
})
export class LandingMockComponent {
  readonly kind = input.required<LandingMockKind>();
  protected readonly n = NAMES;
  protected readonly rows = RANKING_ROWS;
  protected readonly odds = FINISH_ODDS;
  protected readonly code = TV_CODE;
  protected readonly playing = signal(false);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') {
        this.playing.set(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          this.playing.set(true);
          observer.disconnect();
        },
        { threshold: 0.4 },
      );
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
