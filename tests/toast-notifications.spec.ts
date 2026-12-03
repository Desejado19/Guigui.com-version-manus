import { expect, test } from './fixtures';

const CITIZEN = { email: 'cidadao.teste@guigui.com', password: 'Guigui@2026!' };

test.describe('Toast notifications', () => {
  test('shows error toast on failed login and success toast on successful login', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Entrar/i }).first().click();

    // Error toast
    await page.locator('input[type="email"]').first().fill('wrong@example.com');
    await page.locator('input[type="password"]').first().fill('wrongpassword');
    await page.locator('button[type="submit"]').filter({ hasText: /^Entrar$/ }).click();
    const errorToast = page.getByText('Falha no início de sessão');
    await expect(errorToast).toBeVisible({ timeout: 10_000 });
    // a11y: error toast uses role alert
    await expect(page.locator('[role="alert"]').filter({ hasText: 'Falha no início de sessão' })).toBeVisible();

    // Success toast
    await page.locator('input[type="email"]').first().fill(CITIZEN.email);
    await page.locator('input[type="password"]').first().fill(CITIZEN.password);
    await page.locator('button[type="submit"]').filter({ hasText: /^Entrar$/ }).click();
    const successToast = page.getByText('Sessão iniciada');
    await expect(successToast).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[role="status"]').filter({ hasText: 'Sessão iniciada' })).toBeVisible();
  });

  test('manual close dismisses a toast', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Entrar/i }).first().click();
    await page.locator('input[type="email"]').first().fill('wrong@example.com');
    await page.locator('input[type="password"]').first().fill('wrongpassword');
    await page.locator('button[type="submit"]').filter({ hasText: /^Entrar$/ }).click();
    const toast = page.getByText('Falha no início de sessão');
    await expect(toast).toBeVisible({ timeout: 10_000 });
    // click close button inside toast
    await page.locator('[aria-label="Fechar notificação"]').first().click();
    await expect(toast).toBeHidden({ timeout: 5_000 });
  });
});