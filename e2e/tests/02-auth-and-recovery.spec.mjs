import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  WORKSPACE_URL,
  MASTER_PASS,
  USER_PASS,
  loadState,
  generateTOTP,
  loginWorkspace,
  runShell,
} from './helpers.mjs';

test.describe('02 - Autenticación 2FA y Reactivación 4 Factores tras reinicio', () => {
  test('Login normal con 2FA, reinicio del servicio systemd y reactivación 4 factores desde web', async ({ page }) => {
    const { totpSecrets } = loadState();
    expect(totpSecrets?.ana).toBeTruthy();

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

    await page.fill('#unlock-user', 'ana');
    await page.fill('#unlock-pass', USER_PASS);
    await page.fill('#unlock-totp', generateTOTP(totpSecrets.ana));
    await page.fill('#unlock-master', MASTER_PASS);
    await page.click('#btn-unlock-submit');

    // Debe entrar directamente o pasar al login/app
    await expect(page.locator('#app-view')).toBeVisible({ timeout: 20_000 });

    // Verificar en :8000 que efectivamente quedó desbloqueada
    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#vault-badge')).toContainText(/desbloquead|activ|unlock/i);
  });
});
