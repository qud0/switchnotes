import { expect, Page } from '@playwright/test';

/**
 * Подключает отслеживание ошибок консоли и неперехваченных исключений.
 */
export function attachErrorListeners(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { consoleErrors, pageErrors };
}

/**
 * Перехватывает мутирующие API-запросы (кроме /api/auth/*),
 * чтобы E2E-тесты не изменяли реальную базу данных.
 */
export async function mockMutatingApi(page: Page, delayMs = 150) {
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    const url = req.url();

    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || url.includes('/api/auth/')) {
      return route.continue();
    }

    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    if (url.includes('/api/notes')) {
      let body: Record<string, unknown> = {};
      try {
        body = req.postDataJSON() || {};
      } catch {
        body = {};
      }
      return route.fulfill({
        status: method === 'POST' ? 201 : 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-mock-note-1',
          ...body,
          updatedAt: new Date().toISOString(),
        }),
      });
    }

    if (url.includes('/api/switches')) {
      let body: Record<string, unknown> = {};
      try {
        body = req.postDataJSON() || {};
      } catch {
        body = {};
      }
      return route.fulfill({
        status: method === 'POST' ? 201 : 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-mock-sw-1',
          ports: [],
          ...body,
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
}

/**
 * Переход на раздел через выпадающее меню "Все разделы меню (15)".
 */
export async function navigateToView(page: Page, label: string | RegExp) {
  const allMenuBtn = page.locator('button[title="Все разделы меню (15)"]');
  await allMenuBtn.click();
  await page.locator('.ui-dropdown').getByRole('button', { name: label }).first().click();
}

/**
 * Открывает меню пользователя и переключает роль на Администратор (для доступа к формам).
 */
export async function switchToAdmin(page: Page) {
  await page.getByTestId('user-menu-btn').click();
  const adminRoleBtn = page.getByRole('button', { name: /Администратор/i }).first();
  if (await adminRoleBtn.isVisible().catch(() => false)) {
    await adminRoleBtn.click();
  }
  await expect(page.getByTestId('add-switch-btn')).toBeEnabled();
}
