import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { LandingMockComponent } from './landing-mock.component';

/**
 * The projection section, rendered inside the landing's feature grid.
 */
@Component({
  selector: '[appLandingPath]',
  imports: [TranslocoDirective, LandingMockComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing-path.component.html',
  styleUrl: './landing-path.component.css',
})
export class LandingPathComponent {}
