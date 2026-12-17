import { render } from '@testing-library/angular';
import { describe, expect, it } from 'vitest';
import setupPtBr from '../../../../../public/i18n/setup/pt-BR.json';
import { translocoTesting } from '../../../testing/transloco-testing';
import { FormatAnimationComponent } from './format-animation.component';

async function draw(kind: 'super' | 'groups') {
  const { container } = await render(FormatAnimationComponent, {
    imports: [translocoTesting({ 'setup/pt-BR': setupPtBr })],
    inputs: { kind },
  });
  return container.querySelector('svg') as SVGSVGElement;
}

describe('FormatAnimationComponent', () => {
  it('draws the Super with the round labels, and hides itself from assistive technology', async () => {
    const svg = await draw('super');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(Array.from(svg.querySelectorAll('.label')).map((label) => label.textContent?.trim())).toEqual([
      'RODADA 1 · A COM B',
      'RODADA 2 · A COM C',
      'RODADA 3 · A COM D',
    ]);
    expect(svg.querySelectorAll('.p')).toHaveLength(4);
  });

  it('draws the two groups and the finals, also hidden from assistive technology', async () => {
    const svg = await draw('groups');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(Array.from(svg.querySelectorAll('.label')).map((label) => label.textContent?.trim())).toEqual([
      'GRUPO A',
      'GRUPO B',
      'FINAIS',
    ]);
    expect(svg.querySelectorAll('.p')).toHaveLength(8);
  });
});
