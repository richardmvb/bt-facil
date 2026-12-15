import { fireEvent, render, screen } from '@testing-library/angular';
import { afterEach, describe, expect, it, vi } from 'vitest';
import landingPtBr from '../../../../public/i18n/landing/pt-BR.json';
import { translocoTesting } from '../../testing/transloco-testing';
import { landingSeen } from './data/landing-visit';
import { LandingComponent } from './landing.component';
import { landingFakes } from './landing.fakes';

async function setup(savedCount = 0, tvModeEnabled = false, deviceImportHint = false) {
  const fakes = landingFakes({ buildVersion: 3, tvModeEnabled, deviceImportHint });
  const emitted: string[] = [];
  await render(LandingComponent, {
    imports: [translocoTesting({ 'landing/pt-BR': landingPtBr })],
    providers: fakes.providers,
    inputs: { savedCount },
    on: { start: () => emitted.push('start'), resume: () => emitted.push('resume') },
  });
  return { ...fakes, emitted };
}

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
    expect(screen.getByRole('heading', { level: 1, name: 'Seu torneio. Mais fácil.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Descubra suas chances no torneio.' })).toBeTruthy();
    expect(screen.getByText('v3')).toBeTruthy();
  });

  it('a first visit is offered to create a tournament and to see how it works, not to resume', async () => {
    const { emitted, local, analytics } = await setup();
    expect(screen.queryByRole('button', { name: /Retomar um torneio/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Meus torneios/ })).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /Criar meu torneio/ })[0]);
    expect(emitted).toEqual(['start']);
    expect(landingSeen(local)).toBe(true);
    expect(analytics.calls.map((call) => call.kind === 'capture' && call.event)).toEqual(['landing_cta_clicked']);
  });

  it('"Abrir o app" also starts', async () => {
    const { emitted } = await setup();
    fireEvent.click(button('Abrir o app'));
    expect(emitted).toEqual(['start']);
  });

  it('shows the device-import hint only when enabled and there is no saved tournament', async () => {
    await setup(0, false, true);
    expect(screen.getByRole('status').textContent).toContain('Vai mudar de endereço?');
    expect(screen.getByRole('button', { name: 'Trazer dados' })).toBeTruthy();
  });

  it('does not show the device-import hint when a tournament is saved', async () => {
    await setup(1, false, true);
    expect(screen.queryByText('Vai mudar de endereço? Traga seus torneios deste dispositivo.')).toBeNull();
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
      ['Ranking', 'landing-ranking'],
      ['Compartilhar', 'landing-share'],
      ['Offline', 'landing-offline'],
      ['Projeção', 'landing-projection'],
      ['Conhecer o BT Fácil', 'landing-ranking'],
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
    expect(mocks.map((mock) => mock.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true', 'true', 'true']);
    // jsdom has no IntersectionObserver: the mocks play at once, so a visitor never waits for the finished picture.
    expect(mocks.every((mock) => mock.classList.contains('is-playing'))).toBe(true);
  });

  it('shows the TV section only where the TV mode is on', async () => {
    await setup();
    expect(screen.queryByRole('heading', { name: 'O torneio no telão.' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Telão' })).toBeNull();
  });

  it('offers the TV section and its link when the TV mode is on', async () => {
    await setup(0, true);
    expect(screen.getByRole('heading', { name: 'O torneio no telão.' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Telão' })).toBeTruthy();
  });
});
