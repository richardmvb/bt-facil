import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * The looping scene on a big card of the format screen: a Super (an athlete gets a new partner every round) or Grupos
 * (two groups play, the best of each go to the finals). It is decoration: the card's own text says the same thing, so
 * the SVG is hidden from assistive technology. With reduced motion every animation stops on its first frame, which
 * reads on its own ("RODADA 1 · A COM B", the two groups).
 */
@Component({
  selector: 'app-format-animation',
  imports: [TranslocoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: block' },
  templateUrl: './format-animation.component.html',
  styleUrl: './format-animation.component.css',
})
export class FormatAnimationComponent {
  readonly kind = input.required<'super' | 'groups'>();
}
