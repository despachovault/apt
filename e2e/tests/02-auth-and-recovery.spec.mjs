import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  WORKSPACE_URL,
  MASTER_PASS,
  USER_PASS,
  loadState,
  getFreshTOTP,
  loginWorkspace,
  runShell,
} from './helpers.mjs';

test.describe('02 - Autenticación 2FA y Reactivación 4 Factores tras reinicio', () => {
  test('Login normal con 2FA, reinicio del servicio systemd y reactivación 4 factores desde web', async ({ page }) => {
    const { totpSecrets } = loadState();
    expect(totpSecrets?.ana).toBeTruthy();
    expect(totpSecrets?.pepe).toBeTruthy();

    // 1. Login normal en :8080
    await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);

    // 2. Simular reinicio real del servicio systemd (borra la clave maestra de RAM)
    runShell('sudo systemctl restart despachovault');

    // Esperar a que :8080 vuelva a responder
    await expect
      .poll(async () => {
        try {
          const r = await page.request.get(`${WORKSPACE_URL}/`);
          return r.status();
        } catch {
          return 0;
        }
      }, { timeout: 20_000 })
      .toBe(200);

    // 3. Recargar :8080 y comprobar vista de bóveda bloqueada (4 factores)
    await page.goto(WORKSPACE_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vault-locked-view')).toBeVisible();

    await page.fill('#unlock-user', 'pepe');
    await page.fill('#unlock-pass', USER_PASS);
    await page.fill('#unlock-totp', await getFreshTOTP('pepe', totpSecrets.pepe));
    await page.fill('#unlock-master', MASTER_PASS);
    await page.click('#btn-unlock-submit');

    // Tras reactivar la bóveda, pasa a #login-view o #app-view
    await expect(
      page.locator('#login-view:not(.hidden), #app-view:not(.hidden)').first()
    ).toBeVisible({ timeout: 20_000 });

    if (await page.locator('#login-view').isVisible()) {
      await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);
    }

    // Verificar en :8000 que efectivamente quedó desbloqueada
    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vault-badge')).toContainText(/desbloquead|activ|unlock/i);
  });
});
