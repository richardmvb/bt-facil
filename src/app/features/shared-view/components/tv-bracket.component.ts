import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import type { TvBracketColumn } from './tv-view';

/** The finals bracket: one column per stage, the third place under the final. */
@Component({
  selector: 'app-tv-bracket',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-bracket.component.css',
  templateUrl: './tv-bracket.component.html',
})
export class TvBracketComponent {
  readonly columns = input.required<TvBracketColumn[]>();
}
