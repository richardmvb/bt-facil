import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { formatHours, MINUTES_PER_ROUND } from '../../../domain/tournament-setup/duration-estimate';
import type { TableOption } from '../../../domain/tournament-setup/table-options';
import { AvatarPickerComponent } from '../../avatar-picker.component';
import { ChoiceCardsComponent, type ChoiceOption } from '../../choice-cards.component';
import { GenderToggleComponent } from '../../gender-toggle.component';
import { NumberRangeComponent } from '../../number-range.component';
import { SetupStore } from '../data/setup.store';
import { SetupFeedbackComponent } from './setup-feedback.component';

/**
 * Step 1 of the wizard, the cards version (docs/start-screen-ab-plan.md): the doubles type and the size, then one card
 * per table that exists for them, each with the numbers an athlete feels. Choosing a card makes the same choices the
 * classic screen makes one control at a time (`SetupStore.chooseTable`). Sharing and the moderator stay on this
 * step because the shared tournament is created when it is left; the rest of the controls are under "Ajustes avançados".
 */
@Component({
  selector: 'app-setup-cards',
  imports: [
    TranslocoDirective,
    FormsModule,
    AvatarPickerComponent,
    ChoiceCardsComponent,
    GenderToggleComponent,
    NumberRangeComponent,
    SetupFeedbackComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './setup-cards.component.html',
  styleUrl: './setup-cards.component.css',
})
export class SetupCardsComponent {
  protected readonly store = inject(SetupStore);
  private readonly transloco = inject(TranslocoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly minutesPerRound = MINUTES_PER_ROUND;
  protected readonly cards = computed<ChoiceOption[]>(() =>
    this.store.tableOptions().map((option) => ({
      value: option.id,
      label: this.label(option),
      hint: this.hint(option),
    })),
  );

  private label(option: TableOption): string {
    const size = this.store.state().size;
    if (option.mode === 'super')
      return this.transloco.translate('cards.label.super', { size, courts: option.courts }, 'setup/pt-BR');
    if (option.perPair) return this.transloco.translate('cards.label.fixed', {}, 'setup/pt-BR');
    if (option.groupSize)
      return this.transloco.translate(
        'cards.label.groupsOf',
        { groups: 20 / option.groupSize, size: option.groupSize },
        'setup/pt-BR',
      );
    return this.transloco.translate('cards.label.groups', { size }, 'setup/pt-BR');
  }

  private hint(option: TableOption): string {
    const params = { rounds: option.rounds, matches: option.matchesPerAthlete };
    const first = option.perPair
      ? this.transloco.translate('cards.hint.fixed', params, 'setup/pt-BR')
      : option.withFinals
        ? this.transloco.translate('cards.hint.groups', params, 'setup/pt-BR')
        : this.transloco.translate('cards.hint.super', params, 'setup/pt-BR');
    const parts = [first];
    if (option.resting)
      parts.push(this.transloco.translate('cards.hint.resting', { count: option.resting }, 'setup/pt-BR'));
    if (option.estimate) {
      parts.push(
        this.transloco.translate(
          'cards.hint.estimate',
          {
            min: formatHours(option.estimate.minMinutes),
            max: formatHours(option.estimate.maxMinutes),
          },
          'setup/pt-BR',
        ),
      );
    }
    return parts.join(' · ');
  }

  /** Enter in the name field moves to the first choice instead of leaving the step, as on the classic screen. */
  protected focusChoices(event: Event): void {
    event.preventDefault();
    this.host.nativeElement.querySelector<HTMLElement>('app-choice-cards [role="radio"][tabindex="0"]')?.focus();
  }
}
