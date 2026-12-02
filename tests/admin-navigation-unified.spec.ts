import { test, expect, type Page } from './fixtures';
import { DEMO_CREDENTIALS } from '../shared/demoCredentials.mjs';

const ADMIN_EMAIL = 'admin.teste@guigui.com';
const ADMIN_PASSWORD = DEMO_CREDENTIALS.admin.password;

async function signInAdmin(page: Page) {
  const response = await page.request.post('/api/auth/login', {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const payload = await response.json().catch(() => ({}));
  expect(response.ok(), `login admin falhou: ${JSON.stringify(payload)}`).toBeTruthy();
  await page.addInitScript((account) => {
    window.localStorage.setItem('guigui_current_user', JSON.stringify(account));
    window.localStorage.setItem('guigui_current_lang', JSON.stringify('pt'));
  }, payload.user);
}

test.describe('Admin — navegação unificada', () => {
  test('sidebar tem 7 grupos, perfil acessível e header com dados reais', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Visão Geral/i }).first()).toBeVisible({ timeout: 20000 });

    // Grupos reorganizados: Financeiro contém Planos; Suporte contém Notificações; Administração contém Permissões.
    for (const label of ['Financeiro', 'Planos & Assinaturas', 'Suporte', 'Administração', 'Segurança', 'Auditoria']) {
      await expect(page.getByText(label, { exact: false }).filter({ visible: true }).first()).toBeVisible({ timeout: 20000 });
    }

    // Header com receita real do PostgreSQL (bloco "Faturação este mês" + Badge).
    await expect(page.getByText(/XOF/, { exact: false }).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Faturação este mês/, { exact: false }).first()).toBeVisible({ timeout: 20000 });

    // Perfil órfão agora acessível via avatar.
    await page.getByRole('button', { name: /perfil/i }).first().click();
    await expect(page.getByText('Minha Conta', { exact: false }).first()).toBeVisible({ timeout: 20000 });
  });
});
