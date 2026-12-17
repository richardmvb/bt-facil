import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import type { TournamentMode } from '../../../core/models';
import { FormatAnimationComponent } from './format-animation.component';

export interface FormatHelpDialogData {
  /** The format the sheet explains. */
  mode: TournamentMode;
}

/** Id of the sheet's title, which names it (aria-labelledby). */
export const FORMAT_HELP_TITLE_ID = 'format-help-title';

/**
 * "Como funciona o Super / Grupos": the large animation and three short facts (no number that depends on the table),
 * opened from a big card of the format screen with `DialogService.open` (a sheet on a phone). "Escolher" closes it
 * with the mode, and the screen chooses it as the card would; any other way of closing says nothing.
 */
@Component({
  selector: 'app-format-help-dialog',
  imports: [TranslocoDirective, ButtonComponent, FormatAnimationComponent],
  providers: [provideTranslocoScope('setup')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'format-help-modal' },
  templateUrl: './format-help-dialog.component.html',
  styleUrl: './format-help-dialog.component.css',
})
export class FormatHelpDialogComponent {
  private readonly ref = inject<DialogRef<TournamentMode>>(DialogRef);
  protected readonly mode = inject<FormatHelpDialogData>(DIALOG_DATA).mode;
  protected readonly titleId = FORMAT_HELP_TITLE_ID;

  protected choose(): void {
    this.ref.close(this.mode);
  }

  protected close(): void {
    this.ref.close();
  }
}
