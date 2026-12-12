import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  WORKSPACE_URL,
  PORTAL_URL,
  CLIENT_URL,
  USER_PASS,
  loadState,
  generateTOTP,
} from './helpers.mjs';

const EVIDENCE_DIR = path.resolve(process.cwd(), 'alpha-evidence');

// Grabar vídeo completo, capturas y traza aunque todo pase correctamente
test.use({
  video: 'on',
  screenshot: 'on',
  trace: 'on',
});

async function snap(page, name) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  await page.screenshot({ path: path.join(EVIDENCE_DIR, `${name}.png`), fullPage: true });
}

test.describe('07 - Rutina Final: Usuario Normal Simulado (con Vídeo y Capturas)', () => {
  test('Recorrido completo de un usuario humano real en Workspace, Web Pública y Portal Cliente', async ({ page }) => {
    const { totpSecrets, clientUser, clientPassword } = loadState();
    expect(totpSecrets?.pepe).toBeTruthy();

    // 1. Entrar al Workspace como usuario normal (pepe)
    await page.goto(WORKSPACE_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#login-view')).toBeVisible({ timeout: 20_000 });
    await snap(page, '01-pantalla-login');

    await page.fill('#login-user', 'pepe');
    await page.fill('#login-pass', USER_PASS);
    await page.fill('#login-totp', generateTOTP(totpSecrets.pepe));
    await page.click('#btn-login-submit');
    await expect(page.locator('#app-view')).toBeVisible({ timeout: 20_000 });

    // 2. Trabajar en su Drive personal: crear carpeta y subir nota
    await page.click('#btn-new-menu');
    await page.click('#menu-new-folder');
    await page.fill('#prompt-input', 'Notas_Pepe_2026');
    await page.click('#prompt-ok');
    await expect(page.locator('#files-tbody')).toContainText('Notas_Pepe_2026');

    await page.locator('#files-tbody', { hasText: 'Notas_Pepe_2026' }).getByText('Notas_Pepe_2026').click();
    const noteFile = path.resolve('/tmp', 'nota_usuario_normal.txt');
    fs.writeFileSync(noteFile, 'Nota cotidiana creada por Pepe en su espacio personal.\n');
    await page.setInputFiles('#file-picker', noteFile);
    await expect(page.locator('#files-tbody')).toContainText('nota_usuario_normal.txt', { timeout: 20_000 });
    await snap(page, '02-drive-usuario');

    // 3. Consultar al Asistente IA
    await page.click('#btn-open-ai');
    await expect(page.locator('#ai-assistant-modal')).toBeVisible();
    await page.fill('#ai-question-input', 'Resume mis documentos recientes');
    await page.click('#ai-submit-btn');
    await expect(page.locator('#ai-answer-box')).toBeVisible({ timeout: 20_000 });
    await snap(page, '03-asistente-ia');
    await page.click('#ai-close');

    // 4. Revisar Correo y responder
    await page.click('#tab-mail');
    await expect(page.locator('#mail-pane')).toBeVisible();
    await page.click('#btn-refresh-mail');
    await snap(page, '04-correo-bandeja');

    // 5. Revisar Calendario
    await page.click('#tab-calendar');
    await expect(page.locator('#calendar-pane')).toBeVisible();
    await snap(page, '05-calendario');

    // 6. Visitar la Web Pública del despacho (:8090)
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText('Despacho Jurídico E2E');
    await snap(page, '06-web-publica');

    // 7. Entrar al Área de Clientes (:8091/clientes) si hay credenciales generadas
    if (clientUser && clientPassword) {
      await page.goto(`${CLIENT_URL}/clientes`, { waitUntil: 'domcontentloaded' });
      await page.fill('#c-user', clientUser);
      await page.fill('#c-pass', clientPassword);
      await page.locator('#login-form button[type="submit"]').click();
      await expect(page.locator('#view-app')).toBeVisible({ timeout: 15_000 });
      await snap(page, '07-portal-cliente');
    }
  });
});
