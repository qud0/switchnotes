import { test, expect } from '@playwright/test';
import { attachErrorListeners, navigateToView, switchToAdmin } from './helpers';

test.describe('Modals, Dropdowns, ConfirmDialog & EmptyState', () => {
  test.beforeEach(async ({ viewport }) => {
    if (viewport && viewport.width < 1024) {
      test.skip(true, 'Desktop modal/dropdown interactions');
    }
  });

  test('дропдауны в Header, AlertsModal и CommandPalette (Ctrl+K)', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await page.goto('/');

    // Дропдаун "Инструменты"
    const toolsBtn = page.getByTestId('tools-menu-btn');
    await toolsBtn.click();
    await expect(page.locator('.ui-dropdown')).toBeVisible();
    // Закрываем кликом по backdrop
    await page.locator('.fixed.inset-0.z-40').click({ position: { x: 10, y: 10 } });
    await expect(page.locator('.ui-dropdown')).toBeHidden();

    // AlertsModal по колокольчику
    await page.getByTestId('alerts-btn').click();
    await expect(page.getByText(/Журнал алертов/i)).toBeVisible();
    await page.getByRole('button', { name: /Закрыть/i }).first().click();
    await expect(page.getByText(/Журнал алертов/i)).toBeHidden();

    // CommandPalette (Ctrl+K) и закрытие по Escape
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/Поиск|Быстрый переход|Введите команду/i).last()).toBeVisible();
    await page.keyboard.press('Escape');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('кастомный ConfirmDialog при закрытии грязной формы SwitchModal', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await page.goto('/');
    await switchToAdmin(page);

    await page.getByTestId('add-switch-btn').click();
    const nameInput = page.getByPlaceholder(/SW-CORE-01|Например/i).first();
    await nameInput.fill('sw-dirty-check');

    // Нажимаем крестик Закрыть — должен появиться кастомный ConfirmDialog
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Несохраненные изменения')).toBeVisible();

    // Нажимаем Отмена в ConfirmDialog — форма остаётся с введённым текстом
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click();
    await expect(nameInput).toHaveValue('sw-dirty-check');

    // Снова закрываем и подтверждаем
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть без сохранения' }).click();
    await expect(page.getByRole('heading', { name: 'Добавить кастомный коммутатор' })).toBeHidden();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('EmptyState при пустом результате поиска и восстановление списка', async ({ page }) => {
    await page.goto('/');
    await navigateToView(page, /Коммутаторы/i);

    const searchInput = page.getByPlaceholder('Поиск... (Ctrl+K)');
    await searchInput.fill('nonexistent_switch_xyz_999');

    await expect(page.getByText('Ничего не найдено').first()).toBeVisible();
    await expect(page.getByText('Попробуйте изменить поисковый запрос').first()).toBeVisible();

    await searchInput.fill('');
    await expect(page.getByText('Ничего не найдено')).toBeHidden();
  });
});
