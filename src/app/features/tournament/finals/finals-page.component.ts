import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { CardComponent } from '@ui/card/card.component';
import { ChoiceCardsComponent } from '../../choice-cards.component';
import { TournamentStore } from '../data/tournament.store';
import { FinalsCardComponent } from './finals-card.component';

/**
 * Finais: the card that generates the finals once the schedule is over (with the format choice), and the finals with
 * their podium. It has its own menu item and its own chunk. The page is the `<section>` itself, and it keeps the
 * classes of the ranking page, so the finals look as they did when they sat under the ranking.
 */
@Component({
  selector: 'section[appFinalsPage]',
  imports: [
    TranslocoDirective,
    ButtonComponent,
    CardComponent,
    NgTemplateOutlet,
    FinalsCardComponent,
    ChoiceCardsComponent,
  ],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'content-grid ranking-page finals-page' },
  templateUrl: './finals-page.component.html',
  styleUrl: './finals-page.component.css',
})
export class FinalsPageComponent {
  protected readonly store = inject(TournamentStore);
}
