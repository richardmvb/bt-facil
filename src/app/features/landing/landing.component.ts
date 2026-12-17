import { scrollBehavior } from '../../core/motion';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { provideTranslocoScope, TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { ButtonComponent } from '@ui/button/button.component';
import { LandingHeroComponent } from './components/landing-hero.component';
import { LandingMockComponent } from './components/landing-mock.component';
import { LandingPathComponent } from './components/landing-path.component';
import { LandingCtaSource, LandingStore } from './data/landing.store';

/** The sections the page links to. */
type LandingSection = 'landing-steps' | 'landing-formats' | 'landing-finals' | 'landing-tv' | 'landing-faq';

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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** How many tournaments this device has saved: offers "Meus torneios" and "Retomar um torneio" when any. */
  readonly savedCount = input(0);
  readonly start = output<void>();
  readonly resume = output<void>();
  /**
   * The phone's bottom bar ("Criar meu torneio"): shown while neither the hero's buttons nor the final call are on
   * screen, so the page never shows the same button twice. Above phone width the bar is hidden by CSS and the
   * header sticks instead.
   */
  protected readonly stickyShown = signal(false);
  protected readonly steps = ['format', 'names', 'link'] as const;
  /** The format cards (`formats.cards.<id>`), each a link to its page in public/formatos. */
  protected readonly formats = [
    { id: 'super8', page: 'super-8' },
    { id: 'super12', page: 'super-12' },
    { id: 'super16', page: 'super-16' },
    { id: 'superMisto', page: 'super-misto' },
    { id: 'groups', page: 'grupos' },
    { id: 'fixedPairs', page: 'duplas-fixas' },
  ] as const;

  private readonly hero = viewChild<LandingHeroComponent, ElementRef<HTMLElement>>(LandingHeroComponent, {
    read: ElementRef,
  });
  private readonly finalCall = viewChild<ElementRef<HTMLElement>>('finalCall');

  constructor() {
    const destroyRef = inject(DestroyRef);
    let observer: IntersectionObserver | undefined;
    // The page renders once its text has loaded, so wait for both elements instead of the first render.
    afterRenderEffect(() => {
      const actions = this.hero()?.nativeElement.querySelector('.hero-actions');
      const final = this.finalCall()?.nativeElement;
      if (observer || !actions || !final || typeof IntersectionObserver === 'undefined') return;
      const onScreen = new Map<Element, boolean>();
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) onScreen.set(entry.target, entry.isIntersecting);
        this.stickyShown.set(onScreen.get(actions) === false && onScreen.get(final) === false);
      });
      observer.observe(actions);
      observer.observe(final);
      destroyRef.onDestroy(() => observer?.disconnect());
    });
  }

  protected startTournament(source: LandingCtaSource): void {
    this.store.start(source);
    this.start.emit();
  }

  protected resumeTournament(): void {
    this.store.resume();
    this.resume.emit();
  }

  protected scrollTo(section: LandingSection): void {
    this.host.nativeElement
      .querySelector(`#${section}`)
      ?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  }
}
