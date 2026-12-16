import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { TournamentStore } from '../data/tournament.store';

/** "Iniciar novo torneio": in Dados while the tournament runs, above the tabs once it has finished. The shell confirms. */
@Component({
  selector: 'article[appNewTournamentCard]',
  imports: [TranslocoDirective, ButtonComponent],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'surface-card full-card data-card' },
  template: `
    <ng-container *transloco="let t; prefix: 'organizer.newTournament'">
      <div>
        <span class="card-kicker">{{ t('kicker') }}</span>
        <h2>{{ finished() ? t('titleFinished') : t('title') }}</h2>
        <p class="muted">{{ t('text') }}</p>
      </div>
      <div class="button-row">
        <button
          uiButton
          [variant]="finished() ? 'primary' : 'danger'"
          type="button"
          (click)="store.request({ kind: 'reset' })"
        >
          {{ t('start') }}
        </button>
      </div>
    </ng-container>
  `,
})
export class NewTournamentCardComponent {
  protected readonly store = inject(TournamentStore);
  readonly finished = input(false);
}
