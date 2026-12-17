import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { SetupStore } from '../data/setup.store';
import { ScreenHeadingDirective } from './screen-heading.directive';

/** The second screen of the onboarding: the tournament's name, with two suggestions, or skip it and keep the date. */
@Component({
  selector: 'app-setup-name',
  imports: [TranslocoDirective, FormsModule, ButtonComponent, ScreenHeadingDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './setup-name.component.html',
  styleUrl: './onboarding-screens.css',
})
export class SetupNameComponent {
  protected readonly store = inject(SetupStore);
  protected readonly format = computed(() => this.store.formatWord(this.store.chosenMode()));
  protected readonly suggestions = computed(() =>
    this.store.nameSuggestions().map((suggestion) => ({ suggestion, label: this.store.suggestionLabel(suggestion) })),
  );

  /** Enter in the field is Continuar. */
  protected submit(event: Event): void {
    event.preventDefault();
    this.store.continueName();
  }
}
