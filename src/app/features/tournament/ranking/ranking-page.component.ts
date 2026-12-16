import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { provideTranslocoScope } from '@jsverse/transloco';
import { RankingBoardComponent } from '../components/ranking-board/ranking-board.component';
import { RankingViewComponent } from '../components/ranking-view.component';
import { TournamentStore } from '../data/tournament.store';

/**
 * Ranking: the standings only. Groups of 20 and 24 show the ranking board; the other formats keep the tables. The
 * finals have their own page (`finals/`). The page is the `<section>` itself, so the DOM keeps its shape.
 */
@Component({
  selector: 'section[appRankingPage]',
  imports: [RankingViewComponent, RankingBoardComponent],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'content-grid ranking-page' },
  templateUrl: './ranking-page.component.html',
})
export class RankingPageComponent {
  protected readonly store = inject(TournamentStore);
}
