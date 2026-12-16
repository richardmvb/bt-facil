import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { provideTranslocoScope, TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { CardComponent } from '@ui/card/card.component';
import { LocalLiveLink } from '../../../core/local-live-link';
import { TournamentReportComponent } from '../components/tournament-report.component';
import { TournamentStore } from '../data/tournament.store';
import { DataCardComponent } from './data-card.component';
import { LiveLinkCardComponent } from './live-link-card.component';
import { NewTournamentCardComponent } from './new-tournament-card.component';
import { SyncCardComponent } from './sync-card.component';

type SettingsTab = 'share' | 'tournament' | 'data';

/**
 * Ajustes, in three tabs: Compartilhar (the final report, the live link and the sync card), Torneio (the rules that
 * can still change, saved at once, and what the draw fixed) and Dados (backup, "Iniciar novo torneio" and the way
 * back to the landing page). The page only opens once the schedule exists, so the rules of the draw are a summary.
 * Once the tournament has finished, "Iniciar novo torneio" is a card above the tabs. The cards that carry their own
 * actions are children that are the `<article>` themselves.
 */
@Component({
  selector: 'section[appSettingsPage]',
  imports: [
    FormsModule,
    TranslocoDirective,
    TranslocoPipe,
    ButtonComponent,
    CardComponent,
    TournamentReportComponent,
    LiveLinkCardComponent,
    NewTournamentCardComponent,
    SyncCardComponent,
    DataCardComponent,
  ],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'content-grid settings-page' },
  templateUrl: './settings-page.component.html',
  styleUrl: './settings-page.component.css',
})
export class SettingsPageComponent {
  protected readonly store = inject(TournamentStore);
  protected readonly liveLink = inject(LocalLiveLink);
  /** Not stored: the page opens on Compartilhar every time. */
  protected readonly tab = signal<SettingsTab>('share');
  /** A shared tournament that is running, with no sync card: its invite is on Visão geral, so this tab has nothing. */
  protected readonly shareEmpty = computed(
    () => this.store.isShared() && !this.store.state().finishedAt && !this.store.shell().syncAvailable,
  );
}
