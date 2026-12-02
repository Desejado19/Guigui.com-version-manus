import { expect, test, type Page } from './fixtures';
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_CREDENTIALS } from '../shared/demoCredentials.mjs';

/**
 * CERTIFICAÇÃO DE PAGINAÇÃO — regra: todas as listas da plataforma mostram
 * exactamente 20 registos por página.
 *
 * Percorre os três painéis (Administração, Empresa, Cidadão) e as áreas
 * públicas, incluindo os drill-downs "Submódulos…", e falha se:
 *   1. alguma tabela/lista/grelha de registos renderizar mais de 20 itens;
 *   2. uma lista que pagina apresentar um seletor com tamanhos diferentes de 20.
 *
 * Evidência em `audit/pagination-20.json`.
 */

const DEMO = {
  citizen: DEMO_CREDENTIALS.citizen,
  business: DEMO_CREDENTIALS.business,
  admin: { email: 'admin.teste@guigui.com', password: 'Guigui2026!' },
} as const;

const ENTRY_LABEL = {
  citizen: 'A minha área pessoal',
  business: 'Área da Minha Empresa',
  admin: 'Administração Guigui.com',
} as const;

type Role = keyof typeof ENTRY_LABEL;

const OUT_FILE = path.resolve('audit/pagination-20.json');
const report: Array<Record<string, unknown>> = [];

function persist() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2), 'utf8');
}

async function loginApi(page: Page, account: { email: string; password: string }) {
  const response = await page.request.post('/api/auth/login', { data: account });
  const payload = await response.json().catch(() => ({}) as any);
  expect(response.ok(), `login falhou (${account.email}): ${JSON.stringify(payload)}`).toBeTruthy();
  return payload.user as { id: string; role: string; name: string; email: string };
}

async function signIn(page: Page, role: Role) {
  const user = await loginApi(page, DEMO[role]);
  const session = (await page.request.storageState()).cookies.find((c) => c.name === 'guigui_session');
  if (session) {
    await page.context().addCookies([
      {
        name: 'guigui_session',
        value: session.value,
        url: test.info().project.use.baseURL ?? 'http://localhost:3000',
        httpOnly: true,
        sameSite: 'Lax',
        secure: false,
      },
    ]);
  }
  await page.addInitScript(
    (current: { user: object }) => {
      window.localStorage.setItem('guigui_current_user', JSON.stringify(current.user));
      window.localStorage.setItem('guigui_current_lang', JSON.stringify('pt'));
    },
    { user },
  );
  return user;
}

async function openDashboard(page: Page, role: Role) {
  await page.goto('/');
  await expect(page.getByTitle('Sessão Iniciada')).toBeVisible({ timeout: 30_000 });
  await page.getByTitle('Sessão Iniciada').click();
  const entry = page.locator('button').filter({ hasText: ENTRY_LABEL[role] }).first();
  await expect(entry).toBeVisible({ timeout: 15_000 });
  await entry.click();
  await expect(page.locator('.guigui-profile-dashboard')).toBeVisible({ timeout: 30_000 });
}

type DetectedList = {
  kind: 'tabela' | 'lista' | 'grelha';
  label: string;
  count: number;
  sample: string;
};

/** Deteta listas de registos dentro da área de conteúdo visível. */
async function detectLists(page: Page, scope: 'dashboard' | 'public' = 'dashboard'): Promise<DetectedList[]> {
  return page.evaluate((mode) => {
    const root =
      (mode === 'dashboard' ? document.querySelector('.guigui-profile-dashboard') : document.querySelector('main')) ||
      document.body;

    const isVisible = (el: Element) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
    };
    const clean = (value: string) => (value || '').replace(/\s+/g, ' ').trim();
    const excluded = (el: Element) =>
      !!el.closest('aside, nav, [role="tablist"], [role="menu"], [role="dialog"], header, select, svg, script, style');

    const labelFor = (el: Element) => {
      const section = el.closest('section');
      const heading = section?.querySelector('h1, h2, h3, h4');
      const own = el.getAttribute('aria-label') || el.querySelector('caption')?.textContent || '';
      return clean(heading?.textContent || own || '').slice(0, 90);
    };

    const found: Array<{ kind: 'tabela' | 'lista' | 'grelha'; label: string; count: number; sample: string; el: Element }> = [];

    const push = (kind: 'tabela' | 'lista' | 'grelha', el: Element, count: number, sample: string) => {
      if (count < 2) return;
      if (found.some((item) => item.el === el)) return;
      found.push({ kind, label: labelFor(el), count, sample: sample.slice(0, 100), el });
    };

    root.querySelectorAll('table, [role="table"], [role="grid"]').forEach((table) => {
      if (!isVisible(table) || excluded(table)) return;
      const bodyRows = Array.from(table.querySelectorAll('tbody tr, [role="row"]')).filter(isVisible);
      const headerRows = table.querySelectorAll('thead tr').length;
      const count = bodyRows.length || Math.max(0, table.querySelectorAll('tr').length - headerRows);
      push('tabela', table, count, clean((bodyRows[0] as HTMLElement)?.innerText || ''));
    });

    root.querySelectorAll('ul, ol, [role="list"]').forEach((list) => {
      if (!isVisible(list) || excluded(list)) return;
      const items = Array.from(list.querySelectorAll(':scope > li, :scope > [role="listitem"]')).filter(isVisible);
      if (items.length < 2) return;
      push('lista', list, items.length, clean((items[0] as HTMLElement).innerText || ''));
    });

    const candidates: Element[] = [];
    const candidateRecords = new Map<Element, number>();
    root.querySelectorAll('div, section, article, form, main').forEach((parent) => {
      if (!isVisible(parent) || excluded(parent)) return;
      const children = Array.from(parent.children);
      if (children.length < 3) return;
      const groups = new Map<string, Element[]>();
      children.forEach((child) => {
        const signature = `${child.tagName}|${typeof child.className === 'string' ? child.className : ''}`;
        const group = groups.get(signature) ?? [];
        group.push(child);
        groups.set(signature, group);
      });
      groups.forEach((group) => {
        if (group.length < 3) return;
        const contentful = group.filter((child) => {
          const rect = child.getBoundingClientRect();
          const text = clean((child as HTMLElement).innerText || '');
          return rect.height >= 28 && text.length >= 8 && isVisible(child);
        });
        if (contentful.length < 3) return;
        const recordLike = contentful.filter((child) => {
          const text = clean((child as HTMLElement).innerText || '');
          return text.length >= 24 && child.querySelectorAll('button, a, input, select').length <= 8;
        });
        if (recordLike.length >= 3) {
          candidates.push(parent);
          candidateRecords.set(parent, Math.max(candidateRecords.get(parent) ?? 0, recordLike.length));
        }
      });
    });

    const topLevel = candidates.filter(
      (candidate) =>
        !candidates.some(
          (other) =>
            other !== candidate &&
            other.contains(candidate) &&
            (candidateRecords.get(other) ?? 0) >= (candidateRecords.get(candidate) ?? 0) + 2,
        ),
    );

    topLevel.forEach((container) => {
      const children = Array.from(container.children).filter(
        (child) => isVisible(child) && clean((child as HTMLElement).innerText || '').length >= 24,
      );
      if (children.length < 3) return;
      push('grelha', container, candidateRecords.get(container) ?? children.length, clean((children[0] as HTMLElement).innerText || ''));
    });

    const withoutNested = found.filter(
      (item) => !found.some((other) => other !== item && item.el.contains(other.el) && other.kind === item.kind),
    );

    return withoutNested.map(({ kind, label, count, sample }) => ({ kind, label, count, sample })).slice(0, 20);
  }, scope);
}

/** Lista de tamanhos oferecidos pelo seletor de paginação da vista, se existir. */
async function paginationSizes(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const nav = Array.from(document.querySelectorAll('nav')).find(
      (item) => item.getAttribute('aria-label') === 'Paginação' && item.querySelector('select'),
    );
    if (!nav) return [];
    const select = nav.querySelector('select') as HTMLSelectElement | null;
    return select ? Array.from(select.options).map((option) => Number(option.value)) : [];
  });
}

async function auditView(page: Page, role: string, moduleLabel: string, submodule: string) {
  const lists = await detectLists(page);
  const sizes = await paginationSizes(page);
  const violations = lists
    .filter((list) => list.count > 20)
    .map((list) => ({ kind: list.kind, label: list.label, count: list.count, sample: list.sample }));
  const badSizes = sizes.filter((size) => size !== 20);

  report.push({ role, module: moduleLabel, submodule, lists, paginationSizes: sizes, violations, badSizes });
  persist();

  expect(violations, `${role} › ${moduleLabel} › ${submodule}: listas com mais de 20 registos`).toEqual([]);
  expect(badSizes, `${role} › ${moduleLabel} › ${submodule}: tamanhos de página diferentes de 20`).toEqual([]);
}

async function clickSidebarLabel(page: Page, label: string) {
  const buttons = page.locator('aside').first().locator('button');
  const total = await buttons.count();
  for (let index = 0; index < total; index += 1) {
    const button = buttons.nth(index);
    if (!(await button.isVisible().catch(() => false))) continue;
    const first = (await button.innerText().catch(() => '')).trim().split('\n')[0].trim();
    if (first === label) {
      await button.click();
      return true;
    }
  }
  return false;
}

async function readSubmoduleButtons(page: Page) {
  const navs = page.locator('.guigui-profile-dashboard nav[aria-label^="Submódulos"]');
  const total = await navs.count();
  const items: Array<{ navIndex: number; buttonIndex: number; label: string }> = [];
  for (let navIndex = 0; navIndex < total; navIndex += 1) {
    const buttons = navs.nth(navIndex).locator('button');
    const count = await buttons.count();
    for (let index = 0; index < count; index += 1) {
      const raw = (await buttons.nth(index).innerText().catch(() => '')).trim().split('\n')[0].trim();
      const label = raw.replace(/\s+\d+$/, '').trim();
      if (label) items.push({ navIndex, buttonIndex: index, label });
    }
  }
  return items;
}

async function scanModule(page: Page, role: string, moduleLabel: string) {
  await page.waitForTimeout(1200);
  await auditView(page, role, moduleLabel, '—');

  const tabslist = page.getByRole('tablist', { name: /^Submódulos de /i }).first();
  if (await tabslist.isVisible().catch(() => false)) {
    const tabs = tabslist.getByRole('tab');
    const total = await tabs.count();
    for (let index = 0; index < total; index += 1) {
      const tab = tabs.nth(index);
      const label = (await tab.innerText().catch(() => '')).trim();
      if (!label) continue;
      await tab.click();
      await page.waitForTimeout(900);
      await auditView(page, role, moduleLabel, label);
    }
    await tabs.nth(0).click();
    await page.waitForTimeout(350);
  }

  const drillItems = await readSubmoduleButtons(page);
  for (const { navIndex, buttonIndex, label } of drillItems) {
    await clickSidebarLabel(page, moduleLabel);
    await page.waitForTimeout(450);
    const target = page
      .locator('.guigui-profile-dashboard nav[aria-label^="Submódulos"]')
      .nth(navIndex)
      .locator('button')
      .nth(buttonIndex);
    if (!(await target.isVisible().catch(() => false))) continue;
    await target.click();
    await page.waitForTimeout(1200);
    await auditView(page, role, moduleLabel, label);

    const back = page.getByRole('button', { name: /voltar ao módulo/i }).first();
    if (await back.isVisible().catch(() => false)) {
      await back.click();
      await page.waitForTimeout(400);
    }
  }
}

async function sweepDashboard(page: Page, role: Role) {
  const aside = page.locator('aside').first();
  const buttons = aside.locator('button');
  const total = await buttons.count();
  const visited: string[] = [];

  for (let index = 0; index < total; index += 1) {
    const button = buttons.nth(index);
    if (!(await button.isVisible().catch(() => false))) continue;
    const raw = (await button.innerText().catch(() => '')).trim();
    const label = raw.split('\n').map((part) => part.trim()).filter(Boolean)[0] ?? '';
    if (!label || visited.includes(label)) continue;
    if (/terminar sess|sair|logout|recolher|expandir|fechar|colapsar/i.test(label)) continue;

    await button.click();
    await page.waitForTimeout(1400);
    visited.push(label);
    await scanModule(page, role, label);
  }
  return visited;
}

test.describe('Paginação fixa de 20 registos por página', () => {
  test.setTimeout(600_000);

  test('Administração', async ({ page }) => {
    await signIn(page, 'admin');
    await openDashboard(page, 'admin');
    const visited = await sweepDashboard(page, 'admin');
    expect(visited.length).toBeGreaterThanOrEqual(10);
  });

  test('Empresa', async ({ page }) => {
    await signIn(page, 'business');
    await openDashboard(page, 'business');
    const visited = await sweepDashboard(page, 'business');
    expect(visited.length).toBeGreaterThanOrEqual(6);
  });

  test('Cidadão', async ({ page }) => {
    await signIn(page, 'citizen');
    await openDashboard(page, 'citizen');
    const visited = await sweepDashboard(page, 'citizen');
    expect(visited.length).toBeGreaterThanOrEqual(4);
  });

  test('Público', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('guigui_current_lang', JSON.stringify('pt')));
    await page.goto('/');
    await page.waitForTimeout(2500);

    const sections: Array<{ name: string; pattern: RegExp; paginates: boolean }> = [
      { name: 'Feed', pattern: /feed bissau/i, paginates: true },
      { name: 'Diretório', pattern: /diretório de empresas|diretorio de empresas/i, paginates: true },
      { name: 'Ofertas', pattern: /ofertas & descontos/i, paginates: true },
      { name: 'Agenda', pattern: /agenda cultural/i, paginates: false },
    ];

    for (const section of sections) {
      const target = page.getByRole('button', { name: section.pattern }).first();
      if (!(await target.isVisible().catch(() => false))) continue;
      await target.click();
      await page.waitForTimeout(1500);

      const lists = await detectLists(page, 'public');
      const violations = lists
        .filter((list) => list.count > 20)
        .map((list) => ({ kind: list.kind, label: list.label, count: list.count, sample: list.sample }));
      const sizes = await paginationSizes(page);

      report.push({ role: 'public', module: section.name, submodule: '—', lists, paginationSizes: sizes, violations, badSizes: sizes.filter((size) => size !== 20) });
      persist();

      expect(violations, `Público › ${section.name}: listas com mais de 20 registos`).toEqual([]);

      if (section.paginates) {
        // Estas listas têm mais de 20 registos: a barra de paginação é obrigatória.
        await expect(
          page.locator('nav[aria-label="Paginação"]').first(),
          `Público › ${section.name}: falta a paginação`,
        ).toBeVisible();
        const sizesForSection = await paginationSizes(page);
        expect(sizesForSection, `Público › ${section.name}: seletor deve oferecer apenas 20`).toEqual([20]);
      }
    }
  });
});
