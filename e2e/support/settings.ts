import type { Page } from '@playwright/test';

/** Ajustes opens on Compartilhar; the other two cards live on Torneio and Dados. */
export async function openSettingsTab(page: Page, tab: 'Compartilhar' | 'Torneio' | 'Dados'): Promise<void> {
  await page.getByRole('button', { name: tab, exact: true }).click();
}

/** The table rules are folded under the summary on the Torneio tab. */
export async function openTableRules(page: Page): Promise<void> {
  await openSettingsTab(page, 'Torneio');
  await page.getByText('Como a tabela é montada', { exact: true }).click();
}
