import { test, expect } from '@playwright/test';
import { attachErrorListeners, mockMutatingApi, navigateToView, switchToAdmin } from './helpers';

test.describe('Forms, Validation, Loading & Toast', () => {
  test.beforeEach(async ({ page, viewport }) => {
    if (viewport && viewport.width < 1024) {
      test.skip(true, 'Form desktop suite runs on 1440x900');
    }
    await mockMutatingApi(page, 250);
  });

  test('форма новой заметки: валидация пустого поля, спиннер при отправке и Toast-уведомление', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await page.goto('/');

    await navigateToView(page, /Заметки/i);
    await expect(page.getByText('Инженерный блокнот')).toBeVisible();

    await page.getByRole('button', { name: /Новая заметка/i }).click();

    const submitBtn = page.getByRole('button', { name: /^Сохранить$/i });
    await expect(submitBtn).toBeVisible();

    // Проверка HTML5 required валидации при пустом заголовке
    const titleInput = page.getByPlaceholder(/Например:|Заголовок/i).first();
    await submitBtn.click();
    const isInvalid = await titleInput.evaluate((el: HTMLInputElement) => !el.validity.valid);
    expect(isInvalid).toBe(true);

    // Заполняем и отправляем форму — проверяем loading (disabled + "Сохранение...") и Toast
    await titleInput.fill('E2E Тестовая заметка');
    await submitBtn.click();

    await expect(page.getByRole('button', { name: /Сохранение\.\.\./i })).toBeDisabled();
    await expect(page.getByText('Заметка создана')).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('форма SwitchModal: проверка обязательных полей и открытия/сохранения', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachErrorListeners(page);
    await page.goto('/');
    await switchToAdmin(page);

    await page.getByTestId('add-switch-btn').click();
    const modalHeading = page.getByRole('heading', { name: 'Добавить кастомный коммутатор' });
    await expect(modalHeading).toBeVisible();

    const nameInput = page.getByPlaceholder(/SW-CORE-01|Например/i).first();
    await nameInput.fill('E2E-SW-TEST');

    const createBtn = page.getByRole('button', { name: /Создать коммутатор/i });
    await expect(createBtn).toBeEnabled();
    await createBtn.click();

    // Модалка закрывается после мокового успешного сохранения
    await expect(modalHeading).toBeHidden();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
