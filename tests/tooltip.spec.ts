import { expect, test } from './fixtures';

test.describe('Tooltip', () => {
  test('renderiza harness e tooltip no hover', async ({ page }) => {
    await page.goto('/?__tooltiptest=1');
    await page.getByTestId('tooltip-harness').waitFor({ state: 'visible', timeout: 15_000 });
    const btn = page.getByRole('button', { name: 'Editar' });
    await btn.hover();
    await expect(page.getByRole('tooltip')).toContainText('Editar informações');
  });

  test('tooltip no foco pelo teclado', async ({ page }) => {
    await page.goto('/?__tooltiptest=1');
    await page.getByTestId('tooltip-harness').waitFor({ state: 'visible', timeout: 15_000 });
    const btn = page.getByRole('button', { name: 'Vendas' });
    await btn.focus();
    await expect(page.getByRole('tooltip')).toContainText('Valor total de vendas do mês.');
  });

  test('tooltip desactivado nao aparece', async ({ page }) => {
    await page.goto('/?__tooltiptest=1');
    await page.getByTestId('tooltip-harness').waitFor({ state: 'visible', timeout: 15_000 });
    const btn = page.getByRole('button', { name: 'Desactivado' });
    await btn.hover();
    await page.waitForTimeout(400);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
  });

  test('responsividade do harness em mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/?__tooltiptest=1');
    await page.getByTestId('tooltip-harness').waitFor({ state: 'visible', timeout: 15_000 });
    const box = await page.getByTestId('tooltip-harness').boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.width).toBeLessThanOrEqual(375);
  });
});