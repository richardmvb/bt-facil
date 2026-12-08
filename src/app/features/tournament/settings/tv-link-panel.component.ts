import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { QrCodeComponent } from '../../../shared/qr-code.component';

@Component({
  selector: 'app-tv-link-panel',
  imports: [TranslocoDirective, ButtonComponent, QrCodeComponent],
  providers: [provideTranslocoScope('organizer')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tv-link-panel' },
  templateUrl: './tv-link-panel.component.html',
  styleUrl: './tv-link-panel.component.css',
})
export class TvLinkPanelComponent {
  readonly url = input.required<string>();
  readonly copyRequested = output<void>();
  readonly linkOpened = output<void>();
}
