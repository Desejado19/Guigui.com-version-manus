import { expect, test } from './fixtures';

test.describe('Toast system - all types', () => {
  test('renders success, error, warning and info toasts', async ({ page }) => {
    await page.goto('/?__toasttest=1');
    await page.getByRole('button', { name: 'success' }).waitFor({ state: 'visible', timeout: 15_000 });

    await page.getByRole('button', { name: 'success' }).click();
    await expect(page.getByText('Sucesso de teste', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'error' }).click();
    await expect(page.getByText('Erro de teste', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'warning' }).click();
    await expect(page.getByText('Aviso de teste', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'info' }).click();
    await expect(page.getByText('Info de teste', { exact: true })).toBeVisible();
  });

  test('dedups identical toasts', async ({ page }) => {
    await page.goto('/?__toasttest=1');
    await page.getByRole('button', { name: 'dedup' }).waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByRole('button', { name: 'dedup' }).click();
    await page.waitForTimeout(200);
    await expect(page.getByText('Duplicado', { exact: true })).toHaveCount(1);
  });

  test('shows simultaneous toasts', async ({ page }) => {
    await page.goto('/?__toasttest=1');
    await page.getByRole('button', { name: 'simultaneous' }).waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByRole('button', { name: 'simultaneous' }).click();
    await page.waitForTimeout(300);
    await expect(page.getByText('Um', { exact: true })).toBeVisible();
    await expect(page.getByText('Dois', { exact: true })).toBeVisible();
    await expect(page.getByText('Três', { exact: true })).toBeVisible();
    await expect(page.getByText('Quatro', { exact: true })).toBeVisible();
  });

  test('manual close removes toast', async ({ page }) => {
    await page.goto('/?__toasttest=1');
    await page.getByRole('button', { name: 'success' }).waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByRole('button', { name: 'success' }).click();
    const toast = page.getByText('Sucesso de teste', { exact: true });
    await expect(toast).toBeVisible();
    await page.locator('[aria-label="Fechar notificação"]').first().click();
    await expect(toast).toBeHidden({ timeout: 5_000 });
  });

  test('responsive on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/?__toasttest=1');
    await page.getByRole('button', { name: 'success' }).waitFor({ state: 'visible', timeout: 15_000 });
    await page.getByRole('button', { name: 'success' }).click();
    await expect(page.getByText('Sucesso de teste', { exact: true })).toBeVisible();
    const box = await page.getByText('Sucesso de teste', { exact: true }).boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375 + 5);
    }
  });
});