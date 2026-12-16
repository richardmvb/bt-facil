import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import type { TournamentState } from '../../../core/models';
import { finalsPreview, type PreviewPair } from '../../../domain/tournament-play/finals-preview';
import { usesKnockoutFinals, usesMixedFinals, usesSemifinalFinals } from '../../../domain/tournament-view/format';
import { shortName } from '../../../domain/tournament-view/tv-names';

export interface FinalsExampleDialogData {
  /** The tournament when the dialog opened: its format choice and pairing. */
  state: TournamentState;
  /** Player ids in ranking order, as the finals would take them now. */
  overall: string[];
  male: string[];
  female: string[];
}

/** Id of the dialog's title, which names it (aria-labelledby). */
export const FINALS_EXAMPLE_TITLE_ID = 'finals-example-title';

/**
 * "Ver exemplo": both finals formats drawn with this tournament's names, so the organizer sees what each choice makes
 * before generating the finals. The bracket builds itself round by round (skipped with reduced motion).
 */
@Component({
  selector: 'app-finals-example-dialog',
  imports: [TranslocoDirective, ButtonComponent, NgTemplateOutlet],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'finals-example-modal' },
  templateUrl: './finals-example-dialog.component.html',
  styleUrl: './finals-example-dialog.component.css',
})
export class FinalsExampleDialogComponent {
  private readonly data = inject<FinalsExampleDialogData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef);
  private readonly names = new Map(this.data.state.players.map((player) => [player.id, shortName(player.name)]));

  protected readonly titleId = FINALS_EXAMPLE_TITLE_ID;
  protected readonly chosen: 'direct' | 'semis' | 'knockout' = usesKnockoutFinals(this.data.state)
    ? 'knockout'
    : usesSemifinalFinals(this.data.state)
      ? 'semis'
      : 'direct';
  protected readonly preview = finalsPreview({
    mixed: usesMixedFinals(this.data.state),
    overall: this.data.overall,
    male: this.data.male,
    female: this.data.female,
    pairing: this.data.state.finalsPairing ?? 'crossed',
  });
  /** Changing it re-creates the bracket, so its animation plays again. */
  protected readonly run = signal([0]);

  protected name(id: string): string {
    return this.names.get(id) ?? '';
  }

  protected drawn(pair: PreviewPair): boolean {
    return pair[1] === null;
  }

  replay(): void {
    this.run.update(([count]) => [count + 1]);
  }

  close(): void {
    this.ref.close();
  }
}
