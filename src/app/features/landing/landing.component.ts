import { scrollBehavior } from '../../core/motion';
import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { LandingHeroComponent } from './components/landing-hero.component';
import { LandingMockComponent } from './components/landing-mock.component';
import { LandingPathComponent } from './components/landing-path.component';
import { LandingStore } from './data/landing.store';
import { DeviceBackupService } from '../../core/device-backup';
import { Notices } from '../../core/notices';

/** The sections the page links to. */
type LandingSection = 'landing-ranking' | 'landing-share' | 'landing-offline' | 'landing-projection' | 'landing-tv';

/**
 * The first-visit page: what BT Facil does, its section links, and the way into the app. Rendered by
 * `AppComponent` with `@defer`, so it is its own chunk. Leaving it is an output; `AppComponent` opens the app
 * (`start`) or the saved tournaments (`resume`).
 */
@Component({
  selector: 'app-landing',
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    ButtonComponent,
    LandingHeroComponent,
    LandingMockComponent,
    LandingPathComponent,
  ],
  providers: [LandingStore, provideTranslocoScope('landing')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.css',
})
export class LandingComponent {
  protected readonly store = inject(LandingStore);
  private readonly backups = inject(DeviceBackupService);
  private readonly notices = inject(Notices);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** How many tournaments this device has saved: offers "Meus torneios" and "Retomar um torneio" when any. */
  readonly savedCount = input(0);
  readonly start = output<void>();
  readonly resume = output<void>();

  protected startTournament(): void {
    this.store.start();
    this.start.emit();
  }

  protected resumeTournament(): void {
    this.store.resume();
    this.resume.emit();
  }

  protected async importBackup(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const result = await this.backups.importFile(file);
    if (!result.ok) {
      this.notices.showKey(result.reason === 'too-large' ? 'backupTooLarge' : 'backupInvalid', 'error');
    }
  }

  protected scrollTo(section: LandingSection): void {
    this.host.nativeElement
      .querySelector(`#${section}`)
      ?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  }
}
