import { test, expect } from '@playwright/test';
import { USER_PASS, loadState, loginWorkspace, logoutWorkspace } from './helpers.mjs';

test.describe('04 - Correo interno y Calendario compartido', () => {
  test('Envía correo interno con etiquetas/reglas y crea evento en Calendario', async ({ page }) => {
    const { totpSecrets } = loadState();
    await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);

    // 1. Pestaña Correo: crear etiqueta y enviar correo interno a @pepe
    await page.click('#tab-mail');
    await expect(page.locator('#mail-pane')).toBeVisible();

    await page.click('#btn-mail-manage-labels');
    await expect(page.locator('#mail-labels-modal')).toBeVisible();
    await page.fill('#mlbl-name', 'Juzgados');
    await page.locator('#mlbl-form button[type="submit"]').click();
    await expect(page.locator('#mlbl-tbody')).toContainText('Juzgados');
    await page.click('#mlbl-close');

    // Redactar y enviar correo interno a pepe
    await page.click('#btn-compose-mail');
    await expect(page.locator('#compose-modal')).toBeVisible();
    await page.fill('#mail-to', '@pepe');
    await page.fill('#mail-subject', 'Urgente: Notificación E2E Juzgado');
    await page.fill('#mail-body', 'Hola Pepe, adjunto revisión del expediente 2026/001.');
    await page.click('#btn-send-mail');
    await expect(page.locator('#compose-modal')).toBeHidden({ timeout: 15_000 });

    // 2. Pestaña Calendario: crear categoría y evento compartido
    await page.click('#tab-calendar');
    await expect(page.locator('#calendar-pane')).toBeVisible();

    await page.click('#btn-cal-cats');
    await expect(page.locator('#cat-modal')).toBeVisible();
    await page.fill('#cat-new-name', 'Arbitrajes');
    await page.locator('#cat-form button[type="submit"]').click();
    await expect(page.locator('#cat-tbody')).toContainText('Arbitrajes');
    await page.click('#cat-close');

    await page.click('#btn-cal-new');
    await expect(page.locator('#event-modal')).toBeVisible();
    const today = new Date().toISOString().slice(0, 10);
    await page.fill('#evt-title', 'Vista Previa E2E');
    await page.fill('#evt-start', `${today}T10:00`);
    await page.fill('#evt-end', `${today}T11:00`);
    await page.fill('#evt-location', 'Juzgado nº 1');
    await page.click('#btn-evt-assign-all');
    await page.locator('#event-form button[type="submit"]').click();
    await expect(page.locator('#event-modal')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('#cal-grid')).toContainText('Vista Previa E2E');

    // Cambiar vista Semana y Agenda
    await page.click('#btn-cal-view-week');
    await expect(page.locator('#cal-week-wrap')).toBeVisible();
    await page.click('#btn-cal-view-agenda');
    await expect(page.locator('#cal-agenda-wrap')).toBeVisible();
    await expect(page.locator('#cal-agenda-tbody')).toContainText('Vista Previa E2E');

    // 3. Cerrar sesión e iniciar como pepe para verificar reglas, filtros, correo y evento
    await logoutWorkspace(page);
    await loginWorkspace(page, 'pepe', USER_PASS, totpSecrets.pepe);

    await page.click('#tab-mail');
    await page.click('#btn-open-rules-top');
    await expect(page.locator('#mail-rules-modal')).toBeVisible();
    await page.fill('#mrule-name', 'Regla Urgente E2E');
    await page.fill('#mrule-subject', 'Urgente');
    await page.locator('#mrule-form button[type="submit"]').click();
    await expect(page.locator('#mrules-list')).toContainText('Regla Urgente E2E', { timeout: 15_000 });
    await page.click('#btn-apply-all-rules');
    await page.click('#mrule-close');

    await page.click('#mchip-internal');
    await page.click('#btn-refresh-mail');
    await expect(page.locator('#mail-list')).toContainText('Urgente: Notificación E2E Juzgado', { timeout: 15_000 });
    await page.locator('#mail-list', { hasText: 'Urgente: Notificación E2E Juzgado' }).getByText('Urgente: Notificación E2E Juzgado').click();
    await expect(page.locator('#mail-reader-content')).toContainText('expediente 2026/001');

    await page.click('#tab-calendar');
    await expect(page.locator('#cal-grid')).toContainText('Vista Previa E2E');
  });
});
