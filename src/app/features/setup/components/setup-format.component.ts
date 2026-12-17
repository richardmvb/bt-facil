import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { DialogService } from '../../../core/dialog.service';
import type { TournamentMode } from '../../../core/models';
import { SetupStore } from '../data/setup.store';
import { FormatAnimationComponent } from './format-animation.component';
import {
  FORMAT_HELP_TITLE_ID,
  FormatHelpDialogComponent,
  type FormatHelpDialogData,
} from './format-help-dialog.component';
import { ScreenHeadingDirective } from './screen-heading.directive';

/**
 * The first screen of the onboarding (docs/onboarding-plan.md): two big animated cards, SUPER and GRUPOS. Tapping one
 * chooses the format and goes to the name; there is no Continuar. "Como funciona" beside each card opens a sheet that
 * explains the format and can choose it. "Já usei antes" is the way to the classic screen.
 */
@Component({
  selector: 'app-setup-format',
  imports: [TranslocoDirective, FormatAnimationComponent, ScreenHeadingDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './setup-format.component.html',
  styleUrl: './onboarding-screens.css',
})
export class SetupFormatComponent {
  protected readonly store = inject(SetupStore);
  private readonly dialog = inject(DialogService);

  protected async openHelp(mode: TournamentMode): Promise<void> {
    this.store.formatHelpOpened(mode);
    const chosen = await this.dialog.open<TournamentMode, FormatHelpDialogData, FormatHelpDialogComponent>(
      FormatHelpDialogComponent,
      { data: { mode }, labelledBy: FORMAT_HELP_TITLE_ID, sheetBelow: 620 },
    );
    if (chosen) this.store.chooseFormat(chosen, 'help');
  }
}
