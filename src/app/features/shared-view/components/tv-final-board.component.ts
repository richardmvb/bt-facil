import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import type { TvFinalBoard } from './tv-view';

/** The final point by point: games, points and the latest points of each pair. */
@Component({
  selector: 'app-tv-final-board',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-final-board.component.css',
  templateUrl: './tv-final-board.component.html',
})
export class TvFinalBoardComponent {
  readonly board = input.required<TvFinalBoard>();
  readonly compact = input(false);
}
