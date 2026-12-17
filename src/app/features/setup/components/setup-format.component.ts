import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { SetupStore } from '../data/setup.store';
import { FormatAnimationComponent } from './format-animation.component';
import { ScreenHeadingDirective } from './screen-heading.directive';

/**
 * The first screen of the onboarding (docs/onboarding-plan.md): two big animated cards, SUPER and GRUPOS. Tapping one
 * chooses the format and goes to the name; there is no Continuar. "Já usei antes" is the way to the classic screen.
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
}
