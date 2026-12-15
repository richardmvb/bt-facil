import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import type { TvRankTableView } from './tv-view';

/** The ranking as the app's table: place, avatar, name, wins and balance, with the line where the finals places end. */
@Component({
  selector: 'app-tv-rank-table',
  imports: [NgTemplateOutlet, TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-rank-table.component.css',
  templateUrl: './tv-rank-table.component.html',
})
export class TvRankTableComponent {
  readonly table = input.required<TvRankTableView>();
}
