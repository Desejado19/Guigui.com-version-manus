import { expect, test } from './fixtures';

test.describe('Skeleton loaders', () => {
  test('renderiza todos os componentes da biblioteca', async ({ page }) => {
    await page.goto('/?__skeltest=1');
    await page.getByTestId('skeleton-harness').waitFor({ state: 'visible', timeout: 15_000 });
    // role status dos skeletons de tabela/lista/form/dashboard
    await expect(page.getByRole('status').first()).toBeVisible();
  });

  test('skeletons desaparecem apos carregamento da pagina de eventos', async ({ page }) => {
    await page.goto('/');
    // Navegar para a aba de eventos via bottom nav se existir
    const eventsTab = page.getByRole('button', { name: /Eventos/i }).first();
    if (await eventsTab.isVisible().catch(() => false)) {
      await eventsTab.click();
    }
    // Aguardar até não haver skeleton preso
    await page.waitForTimeout(3000);
    const stuck = page.locator('[aria-label="A carregar eventos"]');
    await expect(stuck).toHaveCount(0, { timeout: 10_000 });
  });

  test('responsividade do skeleton card em mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/?__skeltest=1');
    await page.getByTestId('skeleton-harness').waitFor({ state: 'visible', timeout: 15_000 });
    const box = await page.getByTestId('skeleton-harness').boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.width).toBeLessThanOrEqual(375);
    }
  });
});
