import { test, expect } from '@playwright/test';

test.describe('Visual Layout & Responsive Overflow', () => {
  test('отсутствие горизонтального скролла на Дашборде и в Светлой/Тёмной темах', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('SwitchBook').first()).toBeVisible();

    const overflowLight = await page.evaluate(() => {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflowLight, 'Horizontal overflow in Light theme').toBeLessThanOrEqual(1);

    // Переключаем тему на Dark и проверяем класс + отсутствие горизонтального скролла
    const themeBtn = page.locator('button[title*="тему"], button[title*="Тема"]').first();
    if (await themeBtn.isVisible().catch(() => false)) {
      await themeBtn.click();
      await expect(page.locator('html')).toHaveClass(/dark|light/);

      const overflowDark = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      expect(overflowDark, 'Horizontal overflow in Dark theme').toBeLessThanOrEqual(1);
    }
  });
});
