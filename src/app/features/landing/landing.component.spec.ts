import { fireEvent, render, screen, within } from '@testing-library/angular';
import { afterEach, describe, expect, it, vi } from 'vitest';
import landingPtBr from '../../../../public/i18n/landing/pt-BR.json';
import type { DoublesFormat } from '../../core/models';
import { withDoublesFormat } from '../../domain/tournament-setup/setup-rules';
import { type TableOption, tableOptions, tableSizes, withTableSize } from '../../domain/tournament-setup/table-options';
import { tournamentState } from '../../testing/tournament-state';
import { translocoTesting } from '../../testing/transloco-testing';
import { landingSeen } from './data/landing-visit';
import { LandingComponent } from './landing.component';
import { landingFakes } from './landing.fakes';

async function setup(savedCount = 0, tvModeEnabled = false) {
  const fakes = landingFakes({ buildVersion: 3, tvModeEnabled });
  const emitted: string[] = [];
  const view = await render(LandingComponent, {
    imports: [translocoTesting({ 'landing/pt-BR': landingPtBr })],
    providers: fakes.providers,
    inputs: { savedCount },
    on: { start: () => emitted.push('start'), resume: () => emitted.push('resume') },
  });
  return { ...fakes, emitted, view };
}

/** A stand-in for the browser's IntersectionObserver (jsdom has none): the test says what is on screen. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  readonly targets: Element[] = [];
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeIntersectionObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  disconnect(): void {
    this.targets.length = 0;
  }
  show(target: Element, isIntersecting: boolean): void {
    this.callback([{ target, isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

const captured = (calls: { kind: string; event?: string; properties?: unknown }[]) =>
  calls.filter((call) => call.kind === 'capture').map((call) => [call.event, call.properties]);

const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('LandingComponent', () => {
  // jsdom has no scrollIntoView: the section-link test installs a spy and this puts back whatever was there.
  const scrollDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  afterEach(() => {
    if (scrollDescriptor) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDescriptor);
    else delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('presents the app and the build version', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Descubra suas chances no torneio.' })).toBeTruthy();
    expect(screen.getByText('v3')).toBeTruthy();
  });

  it('a first visit is offered to create a tournament and to see how it works, not to resume', async () => {
    const { emitted, local, analytics } = await setup();
    expect(screen.queryByRole('button', { name: /Retomar um torneio/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Meus torneios/ })).toBeNull();

    // The phone's bottom bar starts hidden (aria-hidden), so the only "Criar meu torneio" buttons are the page's own.
    const create = screen.getAllByRole('button', { name: /Criar meu torneio/ });
    expect(create).toHaveLength(2);
    fireEvent.click(create[0]);
    fireEvent.click(create[1]);
    expect(emitted).toEqual(['start', 'start']);
    expect(landingSeen(local)).toBe(true);
    expect(captured(analytics.calls)).toEqual([
      ['landing_cta_clicked', { source: 'hero' }],
      ['landing_cta_clicked', { source: 'final' }],
    ]);
  });

  it('"Criar torneio" in the header also starts', async () => {
    const { emitted, analytics } = await setup();
    fireEvent.click(button('Criar torneio'));
    expect(emitted).toEqual(['start']);
    expect(captured(analytics.calls)).toEqual([['landing_cta_clicked', { source: 'nav' }]]);
  });

  describe('the phone bottom bar', () => {
    afterEach(() => {
      delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
      FakeIntersectionObserver.instances = [];
    });

    it('shows only while neither the hero buttons nor the final call are on screen', async () => {
      (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeIntersectionObserver;
      const { emitted, analytics, view } = await setup();
      view.detectChanges();
      const hero = view.container.querySelector('.hero-actions');
      const final = view.container.querySelector('.landing-final');
      const bar = view.container.querySelector('.landing-sticky');
      const observer = FakeIntersectionObserver.instances.find((instance) => instance.targets.includes(hero!));
      if (!hero || !final || !bar || !observer) throw new Error('the bar or what it watches is missing');
      expect(observer.targets).toEqual([hero, final]);

      const shown = () => !bar.hasAttribute('aria-hidden') && !bar.hasAttribute('inert');
      expect(shown()).toBe(false);

      observer.show(hero, false);
      observer.show(final, false);
      view.detectChanges();
      expect(shown()).toBe(true);
      expect(bar.textContent).toContain('Grátis · sem baixar app · sem cadastro');
      // jsdom does not match the phone media query, so the bar keeps its desktop display: none; query it anyway.
      fireEvent.click(within(bar as HTMLElement).getByRole('button', { name: 'Criar meu torneio', hidden: true }));
      expect(emitted).toEqual(['start']);
      expect(captured(analytics.calls)).toEqual([['landing_cta_clicked', { source: 'sticky' }]]);

      observer.show(final, true);
      view.detectChanges();
      expect(shown()).toBe(false);

      observer.show(final, false);
      observer.show(hero, true);
      view.detectChanges();
      expect(shown()).toBe(false);
    });
  });

  it('with saved tournaments it shows how many and offers to resume them', async () => {
    const { emitted, analytics } = await setup(2);
    expect(screen.queryByRole('button', { name: 'Conhecer o BT Fácil' })).toBeNull();
    fireEvent.click(button('Meus torneios 2'));
    expect(screen.getAllByRole('button', { name: 'Retomar um torneio' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Retomar um torneio' })[0]);
    expect(emitted).toEqual(['resume', 'resume']);
    expect(analytics.calls.map((call) => call.kind === 'capture' && call.event)).toEqual([
      'landing_library_clicked',
      'landing_library_clicked',
    ]);
  });

  it('the section links scroll to their section', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await setup();
    const sections: [string, string][] = [
      ['Como funciona', 'landing-steps'],
      ['Formatos', 'landing-formats'],
      ['Finais', 'landing-finals'],
      ['Perguntas', 'landing-faq'],
      ['Conhecer o BT Fácil', 'landing-steps'],
    ];
    for (const [name, id] of sections) {
      scroll.mockClear();
      fireEvent.click(button(name));
      expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
      expect((scroll.mock.contexts[0] as HTMLElement).id).toBe(id);
    }
    expect(screen.getByRole('navigation', { name: 'Seções' })).toBeTruthy();
  });

  it('draws the app as aria-hidden mocks, with no screenshots', async () => {
    const { container, detectChanges } = await render(LandingComponent, {
      imports: [translocoTesting({ 'landing/pt-BR': landingPtBr })],
      providers: landingFakes({ buildVersion: 3 }).providers,
    });
    detectChanges();
    expect(container.querySelectorAll('img')).toHaveLength(0);
    const mocks = [...container.querySelectorAll('app-landing-mock')];
    expect(mocks.map((mock) => mock.getAttribute('aria-hidden'))).toEqual(Array(6).fill('true'));
    expect(container.querySelector('#landing-finals app-landing-mock')).toBeTruthy();
    // jsdom has no IntersectionObserver: the mocks play at once, so a visitor never waits for the finished picture.
    expect(mocks.every((mock) => mock.classList.contains('is-playing'))).toBe(true);
  });

  it('shows the TV section only where the TV mode is on', async () => {
    const { view } = await setup();
    expect(screen.queryByRole('heading', { name: 'O torneio no telão.' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Telão' })).toBeNull();
    expect(view.container.querySelectorAll('#landing-faq details')).toHaveLength(6);
    expect(screen.queryByText('Dá para passar o torneio na TV?')).toBeNull();
  });

  it('offers the TV section, its link and its question when the TV mode is on', async () => {
    const { view } = await setup(0, true);
    expect(screen.getByRole('heading', { name: 'O torneio no telão.' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Telão' })).toBeTruthy();
    expect(view.container.querySelectorAll('#landing-faq details')).toHaveLength(7);
    expect(screen.getByText('Dá para passar o torneio na TV?')).toBeTruthy();
  });

  it('each format card links to its page and says which one, without leaving the landing for the app', async () => {
    const { emitted, local, analytics } = await setup();
    const pages: [string, string][] = [
      ['Super 8', 'super-8'],
      ['Super 12', 'super-12'],
      ['Super 16', 'super-16'],
      ['Super Misto', 'super-misto'],
      ['Grupos', 'grupos'],
      ['Duplas fixas', 'duplas-fixas'],
    ];
    // jsdom cannot navigate: the test stops each link after the component has heard the click.
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    for (const [name, page] of pages) {
      const link = screen.getByRole('link', { name: new RegExp(`^${name} `) });
      expect(link.getAttribute('href')).toBe(`formatos/${page}/`);
      fireEvent.click(link);
    }
    document.removeEventListener('click', stop);
    expect(emitted).toEqual([]);
    expect(landingSeen(local)).toBe(false);
    expect(captured(analytics.calls)).toEqual(
      pages.map(([, format]) => ['landing_cta_clicked', { source: 'format', format }]),
    );
  });
});

describe('the format cards', () => {
  interface Table {
    doubles: DoublesFormat;
    size: number;
    option: TableOption;
  }
  const tables: Table[] = (['open', 'mixed'] as const).flatMap((doubles) => {
    const state = withDoublesFormat(tournamentState(), doubles);
    return tableSizes(state).flatMap((size) =>
      tableOptions(withTableSize(state, size)).map((option) => ({ doubles, size, option })),
    );
  });
  const isSuper = (table: Table, doubles: DoublesFormat) => table.option.mode === 'super' && table.doubles === doubles;
  const cards: Record<keyof typeof landingPtBr.formats.cards, (table: Table) => boolean> = {
    super8: (table) => isSuper(table, 'open') && table.size === 8,
    super12: (table) => isSuper(table, 'open') && table.size === 12,
    super16: (table) => isSuper(table, 'open') && table.size === 16,
    superMisto: (table) => isSuper(table, 'mixed'),
    groups: (table) => table.option.mode === 'groups' && table.option.groupFormat === 'rotating',
    fixedPairs: (table) => table.option.mode === 'groups' && table.option.groupFormat === 'fixed',
  };
  /** How the cards say a set of numbers: "8", "2 ou 3", "8, 12 ou 24", or a run of three or more as "2 a 6". */
  const spoken = (numbers: number[], unit: string) => {
    const values = [...new Set(numbers)].sort((a, b) => a - b);
    const last = values[values.length - 1];
    if (values.length === 1) return `${last} ${unit}`;
    if (values.length > 2 && last - values[0] === values.length - 1) return `${values[0]} a ${last} ${unit}`;
    return `${values.slice(0, -1).join(', ')} ou ${last} ${unit}`;
  };

  it.each(Object.entries(cards))('%s says the sizes and courts the setup offers', (card, matches) => {
    const chosen = tables.filter(matches);
    const text = landingPtBr.formats.cards[card as keyof typeof cards];
    expect(chosen.length).toBeGreaterThan(0);
    expect(text.athletes).toBe(
      spoken(
        chosen.map((table) => table.size),
        'atletas',
      ),
    );
    expect(text.courts).toBe(
      spoken(
        chosen.flatMap((table) => table.option.courtChoices),
        'quadras',
      ),
    );
  });
});
