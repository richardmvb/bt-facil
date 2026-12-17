import { expect, type Page } from '@playwright/test';

/** On the format screen, a big card chooses the format; "Pular" then keeps the date name and opens the variation screen. */
export async function skipToVariation(page: Page, format: 'SUPER' | 'GRUPOS' = 'SUPER'): Promise<void> {
  await page.getByRole('button', { name: new RegExp(format) }).click();
  await page.getByRole('button', { name: /^Pular/ }).click();
  await expect(page.getByRole('heading', { name: 'Quem joga?' })).toBeVisible();
}
