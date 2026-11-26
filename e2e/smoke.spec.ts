import { test, expect } from '@playwright/test';
import { attachErrorListeners, navigateToView } from './helpers';

test.describe('Smoke & Navigation', () => {
  test('загрузка приложения и переходы по ключевым вкладкам без ошибок в консоли', async ({ page, viewport }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);

    await page.goto('/');
    await expect(page.getByText('SwitchBook').first()).toBeVisible();

    if (viewport && viewport.width >= 1024) {
      await expect(page.getByText(/КОММУТАТОРЫ \(/i)).toBeVisible();

      await navigateToView(page, /Дашборд/i);
      await expect(page.getByText(/Мониторинг доступности/i)).toBeVisible();

      await navigateToView(page, /^IPAM$/i);
      await expect(page.getByText(/Интерактивная карта IP/i)).toBeVisible();

      await navigateToView(page, /Заметки/i);
      await expect(page.getByText('Инженерный блокнот')).toBeVisible();
    }

    expect(consoleErrors, 'Console errors detected').toEqual([]);
    expect(pageErrors, 'Uncaught page errors detected').toEqual([]);
  });
});
