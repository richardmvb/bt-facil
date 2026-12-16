import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { completeFinalMatches, completeRoundMatches, expect, generateFinals, test } from './support/fixtures';

const NAMES = [
  'Ana',
  'Bia',
  'Cris',
  'Duda',
  'Eva',
  'Fê',
  'Gabi',
  'Helô',
  'Iris',
  'Ju',
  'Kika',
  'Lia',
  'Mara',
  'Nina',
  'Olga',
  'Paula',
];

/** Draws an open Super 16 on 3 courts (11 rounds). */
async function drawSuper16(page: Page): Promise<void> {
  await page.goto('/');
  // Open doubles: 8, 10, 12, 16, 24; 3 courts make it 11 rounds.
  await page.locator('#setupSize').fill('3');
  await page.locator('#setupCourts').fill('1');
  await page.getByRole('button', { name: /Adicionar jogadores/ }).click();
  await page.getByRole('button', { name: /Adicionar em lote/ }).click();
  const batch = page.getByRole('dialog', { name: 'Adicionar participantes em lote' });
  await batch.getByRole('textbox', { name: 'Lista de participantes' }).fill(NAMES.join('\n'));
  await batch.getByRole('button', { name: 'Gerar prévia' }).click();
  await batch.getByRole('button', { name: /Adicionar 16 participante/ }).click();
  await page.getByRole('button', { name: /Revisar torneio/ }).click();
  await page.getByRole('button', { name: /Gerar tabela/ }).click();
}

/** Draws an open Super 16 on 3 courts (11 rounds), plays every round and opens the Finais page. */
async function playRoundsToFinals(page: Page): Promise<void> {
  await drawSuper16(page);
  await completeRoundMatches(page);
  await page.getByRole('button', { name: 'Ir para as finais →' }).first().click();
}

/** The finals format chosen when the rounds end: an open Super 16 on 3 courts, played to the last round. */
test.describe('finals format', () => {
  // The example dialog builds its bracket with an animation; axe must see the end state, not a half-faded one.
  test.use({ reducedMotion: 'reduce' });

  test('direct finals, a change of mind, then quarterfinals with a seeded draw to the podium', async ({ page }) => {
    test.slow();
    await playRoundsToFinals(page);

    // The choice starts on the direct finals, the finals of every Super until now.
    const format = page.getByRole('radiogroup', { name: 'Formato das finais' });
    await expect(format.getByRole('radio', { name: /Final direta/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('heading', { name: 'Oito classificados' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Duplas das quartas' })).toHaveCount(0);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    // "Ver exemplo" shows both formats with this tournament's names.
    await page.getByRole('button', { name: /Ver exemplo/ }).click();
    const example = page.getByRole('dialog', { name: 'Como ficam as finais' });
    await expect(example.getByRole('region', { name: 'Final direta' }).getByText('Sua escolha')).toBeVisible();
    await expect(example.getByText('Vence Q1 × vence Q2')).toBeVisible();
    const exampleAxe = await new AxeBuilder({ page })
      .include('.finals-example-modal')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(exampleAxe.violations.map((violation) => violation.id)).toEqual([]);
    await example.getByRole('button', { name: 'Entendi' }).click();
    await expect(example).toHaveCount(0);

    await generateFinals(page);
    await expect(page.locator('.final-match')).toHaveCount(2);

    // A change of mind while no final has a score: the finals go away and the choice comes back.
    await page.getByRole('button', { name: 'Trocar formato das finais' }).click();
    await page
      .getByRole('alertdialog', { name: 'Trocar o formato das finais?' })
      .getByRole('button', { name: 'Apagar finais' })
      .click();
    await expect(page.locator('.final-match')).toHaveCount(0);
    await format.getByRole('radio', { name: /Quartas, semi e final/ }).click();
    await expect(page.getByRole('heading', { name: 'Dezesseis classificados' })).toBeVisible();
    await page
      .getByRole('radiogroup', { name: 'Duplas das quartas' })
      .getByRole('radio', { name: /Sorteio com cabeças/ })
      .click();
    await expect(page.getByText('sorteia o parceiro entre o 9º e o 16º; as 8 duplas')).toBeVisible();

    await generateFinals(page);
    await expect(page.locator('.final-match.quarterfinal')).toHaveCount(4);
    await expect(page.locator('.final-match')).toHaveCount(8);
    // Each pass scores what is ready: the quarterfinals, then the semifinals, then the final and the 3rd place.
    const finish = page.getByRole('button', { name: 'Finalizar torneio' });
    for (let pass = 0; pass < 3 && !(await finish.isVisible()); pass++) {
      await completeFinalMatches(page);
      if (pass === 0) await expect(page.getByRole('button', { name: 'Trocar formato das finais' })).toHaveCount(0);
    }
    await expect(finish.first()).toBeVisible();
  });

  test('semifinal and final: 4 crossed pairs, two rounds, then the podium', async ({ page }) => {
    test.slow();
    await playRoundsToFinals(page);
    const format = page.getByRole('radiogroup', { name: 'Formato das finais' });
    await format.getByRole('radio', { name: /Semi e final/ }).click();
    await expect(page.getByRole('heading', { name: 'Oito classificados' })).toBeVisible();
    await expect(page.getByText('Os 8 melhores formam 4 duplas cruzadas')).toBeVisible();
    await page
      .getByRole('radiogroup', { name: 'Duplas das semifinais' })
      .getByRole('radio', { name: /Sorteio com cabeças/ })
      .click();
    await expect(page.getByText('sorteia o parceiro entre o 5º e o 8º; as 4 duplas')).toBeVisible();
    await page.getByRole('button', { name: /Ver exemplo/ }).click();
    const example = page.getByRole('dialog', { name: 'Como ficam as finais' });
    await expect(example.getByRole('region', { name: 'Semi e final' }).getByText('Sua escolha')).toBeVisible();
    await example.getByRole('button', { name: 'Entendi' }).click();

    await generateFinals(page);
    await expect(page.locator('.final-match.semifinal')).toHaveCount(2);
    await expect(page.locator('.final-match')).toHaveCount(4);
    const finish = page.getByRole('button', { name: 'Finalizar torneio' });
    for (let pass = 0; pass < 2 && !(await finish.isVisible()); pass++) await completeFinalMatches(page);
    await expect(finish.first()).toBeVisible();
  });

  test('early finish: the finals open before the last round, and the rest is not played', async ({ page }) => {
    test.slow();
    await drawSuper16(page);
    const rounds = page.locator('.round-tabs button');
    const toFinals = page.getByRole('button', { name: 'Ir para as finais →' }).first();
    let stopped = -1;
    for (let round = 0; round < 11; round++) {
      await rounds.nth(round).click();
      const inputs = page.locator('input.inline-score');
      const count = await inputs.count();
      for (let i = 0; i < count; i += 2) {
        await inputs.nth(i).fill('4');
        await inputs.nth(i + 1).fill(String((i / 2 + round) % 4));
      }
      await expect(rounds.nth(round)).toContainText('✓');
      if (await toFinals.isVisible()) {
        stopped = round;
        break;
      }
    }
    // Everybody has played the same number of matches, from half of them, before the last round.
    expect(stopped).toBeGreaterThanOrEqual(4);
    expect(stopped).toBeLessThan(10);
    await toFinals.click();
    await expect(page.getByText('as rodadas restantes não serão jogadas')).toBeVisible();
    await generateFinals(page);
    await expect(page.locator('.final-match')).toHaveCount(2);
    const stored = (await page.evaluate(() => localStorage.getItem('setpoint.tournament.v1'))) ?? '';
    expect(JSON.parse(stored)).toMatchObject({ earlyFinish: true });
    await completeFinalMatches(page);
    await expect(page.getByRole('button', { name: 'Finalizar torneio' }).first()).toBeVisible();
  });
});
