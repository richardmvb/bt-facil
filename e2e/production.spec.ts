import AxeBuilder from '@axe-core/playwright';
import { createLocalTournament, expect, test } from './support/fixtures';

/** The format pages: plain HTML in public/formatos/<slug>/index.html, served as folders like GitHub Pages does. */
const FORMAT_PAGES = ['super-8', 'super-12', 'super-16', 'super-misto', 'grupos', 'duplas-fixas'];

/**
 * Smoke test of the production build, served the way GitHub Pages serves it: minified, under the
 * / base path, with lazy chunks loaded from there (scripts/serve-dist.cjs, Supabase mocked on
 * the same origin). The rest of the suite runs on the dev server, which keeps Angular's dev-mode checks (NG0100,
 * NG0955, NG0956); this file covers what only the production build can break: the base path, deep links, chunk
 * loading and the Content-Security-Policy without dev mode (the fixture fails a test on any CSP violation).
 *
 * Runs only in the `production` projects (`npm run e2e:prod`, CI job `e2e-production`). Addresses are relative
 * (`./`), so they resolve under the base path.
 */

test.describe('production build: first visit', () => {
  test.use({ onboarding: { skipLanding: false, disableTour: true, skipProfilePrompt: true } });

  test('serves search and social metadata without running JavaScript', async ({ page }) => {
    const response = await page.request.get('./?live=example-token');
    expect(response.ok()).toBe(true);
    const metadata = await page.evaluate(
      (html) => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content');
        return {
          title: doc.title,
          description: meta('meta[name="description"]'),
          canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
          openGraphUrl: meta('meta[property="og:url"]'),
          openGraphTitle: meta('meta[property="og:title"]'),
          openGraphDescription: meta('meta[property="og:description"]'),
          image: meta('meta[property="og:image"]'),
          imageWidth: meta('meta[property="og:image:width"]'),
          imageHeight: meta('meta[property="og:image:height"]'),
          twitterCard: meta('meta[name="twitter:card"]'),
          structuredData: [...doc.querySelectorAll('script[type="application/ld+json"]')].map(
            (script) => JSON.parse(script.textContent ?? '') as unknown,
          ),
        };
      },
      await response.text(),
    );
    expect(metadata.title).toBe('Torneio de beach tennis grátis, do Super 8 ao 16 | BT Fácil');
    expect(metadata.description).toBeTruthy();
    expect(metadata.canonical).toBe('https://btfacil.com.br/');
    expect(metadata.openGraphUrl).toBe(metadata.canonical);
    expect(metadata.openGraphTitle).toBeTruthy();
    expect(metadata.openGraphDescription).toBeTruthy();
    expect(metadata.image).toBe('https://btfacil.com.br/social-card.png');
    expect(metadata.imageWidth).toBe('1200');
    expect(metadata.imageHeight).toBe('630');
    expect(metadata.twitterCard).toBe('summary_large_image');
    expect(metadata.structuredData).toEqual([
      expect.objectContaining({
        '@type': 'WebApplication',
        name: 'BT Fácil',
        url: metadata.canonical,
        inLanguage: 'pt-BR',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
      }),
    ]);

    if (!metadata.image) throw new Error('Social image metadata is missing');
    const image = await page.request.get(new URL(metadata.image).pathname);
    expect(image.ok()).toBe(true);
    expect(image.headers()['content-type']).toContain('image/png');
    const png = await image.body();
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);

    const robots = await page.request.get('./robots.txt');
    expect(robots.ok()).toBe(true);
    expect(await robots.text()).toContain('Sitemap: https://btfacil.com.br/sitemap.xml');
    const sitemap = await page.request.get('./sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    expect(sitemap.headers()['content-type']).toContain('application/xml');
    const locations = await page.evaluate(
      (xml) => {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        if (doc.querySelector('parsererror')) throw new Error('Invalid sitemap XML');
        return [...doc.getElementsByTagNameNS('*', 'loc')].map((node) => node.textContent);
      },
      await sitemap.text(),
    );
    expect(locations).toEqual([
      'https://btfacil.com.br/',
      ...FORMAT_PAGES.map((slug) => `https://btfacil.com.br/formatos/${slug}/`),
    ]);
  });

  test('the landing page opens the setup wizard', async ({ page }) => {
    await page.goto('./');

    await expect(page.getByRole('heading', { name: 'Seu torneio de beach tennis. Mais fácil.' })).toBeVisible();
    // The landing shows HTML/CSS mocks, not images: they prove the landing chunk rendered its sections.
    await expect(page.locator('main app-landing-mock').first()).toBeAttached();
    await page
      .getByRole('button', { name: /Criar meu torneio/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Configure a competição' })).toBeVisible();
  });
});

test.describe('production build: format pages', () => {
  for (const slug of FORMAT_PAGES) {
    test(`${slug} is plain HTML with its metadata and passes axe in light and dark`, async ({ page }) => {
      const response = await page.request.get(`./formatos/${slug}/`);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('text/html');
      const found = await page.evaluate(
        (html) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          return {
            title: doc.title,
            headings: [...doc.querySelectorAll('h1')].map((heading) => heading.textContent?.trim()),
            canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href'),
            openGraphUrl: doc.querySelector('meta[property="og:url"]')?.getAttribute('content'),
            linksHome: [...doc.querySelectorAll('a')].some((link) => link.getAttribute('href') === '/'),
            scripts: doc.querySelectorAll('script').length,
          };
        },
        await response.text(),
      );
      expect(found.title).toMatch(/ de beach tennis: como funciona \| BT Fácil$/);
      expect(found.headings).toHaveLength(1);
      expect(found.canonical).toBe(`https://btfacil.com.br/formatos/${slug}/`);
      expect(found.openGraphUrl).toBe(found.canonical);
      expect(found.linksHome).toBe(true);
      expect(found.scripts).toBe(0);

      await page.goto(`./formatos/${slug}/`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(found.headings[0] ?? '');
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
          .analyze();
        expect(
          results.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
          colorScheme,
        ).toEqual([]);
      }
    });
  }
});

test.describe('production build: returning organizer', () => {
  test('a local tournament is created, survives a reload and opens the ranking', async ({ page }) => {
    await createLocalTournament(page, 'Torneio Produção', './');

    // A reload restores the stored tournament on its overview page.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();

    await page
      .getByRole('button', { name: /Ranking/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Ranking individual' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('a deep link to the dashboard loads under the base path', async ({ page }) => {
    await page.goto('./dashboard');

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('ACESSO RESTRITO')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/dashboard');
  });

  test('the short TV address loads under the base path and asks for the code', async ({ page }) => {
    await page.goto('./tv');

    await expect(page.getByRole('heading', { name: 'Digite o código da TV' })).toBeVisible();
    await expect(page.getByLabel('Código de 6 números')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/tv');
  });

  test('a live link shows the shared tournament', async ({ page }) => {
    // scripts/serve-dist.cjs answers get_local_live_tournament with tests/fixtures/persisted/tournament/v1.json.
    await page.goto('./?live=smoke-token');

    await expect(page.getByRole('heading', { level: 1, name: 'Fixture v1' })).toBeVisible();
  });
});
