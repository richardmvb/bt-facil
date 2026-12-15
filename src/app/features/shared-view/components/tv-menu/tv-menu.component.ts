import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject } from '@angular/core';
import { provideTranslocoScope, TranslocoDirective } from '@jsverse/transloco';
import type { TvLayout } from '../../data/shared-view.store';

export interface TvMenuData {
  /** The mode on screen now: it is marked, and has the focus when the menu opens. */
  layout: TvLayout;
  /** The app version, as the profile panel shows it ("v42", or "dev" without a build number). */
  version: string;
}

/** What the menu closes with; `undefined` (Escape, Voltar, idle) changes nothing. */
export type TvMenuChoice = TvLayout | 'leave';

/** Id of the dialog's title, which names it (aria-labelledby). */
export const TV_MENU_TITLE_ID = 'tv-menu-title';

/** The menu closes by itself after this long without a key press: nobody is at the remote. */
const TV_MENU_IDLE_MS = 15_000;

/**
 * The TV menu: the mode (one screen after another, or a single screen) and the way out of the tournament. It is a
 * dialog opened from the footer's Menu button. Arrows move between the items, Enter picks; Escape, Voltar and 15 s
 * without a key close it. Nothing here needs the remote to send an OK key code: the items are real buttons.
 */
@Component({
  selector: 'app-tv-menu',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('tv')],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'tv-menu', '(keydown)': 'keyed($event)' },
  templateUrl: './tv-menu.component.html',
  styleUrl: './tv-menu.component.css',
})
export class TvMenuComponent {
  protected readonly data = inject<TvMenuData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<TvMenuChoice | undefined>>(DialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly titleId = TV_MENU_TITLE_ID;

  constructor() {
    this.armIdle();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.idleTimer));
  }

  protected pick(choice: TvMenuChoice | undefined): void {
    this.ref.close(choice);
  }

  protected keyed(event: KeyboardEvent): void {
    this.armIdle();
    if (['GoBack', 'BrowserBack', 'XF86Back'].includes(event.key)) {
      event.preventDefault();
      this.pick(undefined);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.move(event.key === 'ArrowDown' ? 1 : -1);
    }
  }

  /** Focus goes to the next or previous item and wraps at the ends. */
  private move(step: 1 | -1): void {
    const items = Array.from(this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button'));
    const from = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(from + step + items.length) % items.length]?.focus();
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.pick(undefined), TV_MENU_IDLE_MS);
  }
}
