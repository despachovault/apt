import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  PORTAL_URL,
  CLIENT_URL,
  USER_PASS,
  loadState,
  saveState,
  loginWorkspace,
} from './helpers.mjs';

test.describe('05 - Web Base Pública (:8090) y Portal de Clientes (:8091)', () => {
  test('Monta la web base en CMS, crea cliente, verifica web pública (incluso con bóveda bloqueada) y prueba portal cliente', async ({ page }) => {
    const { totpSecrets } = loadState();
    await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);

    // 1. Abrir pestaña 🌐 Web y Clientes
    await page.click('#tab-portal');
    await expect(page.locator('#portal-pane')).toBeVisible();

    // Configurar Tema de la Web Base
    await page.click('[data-psec="theme"]');
    await expect(page.locator('#portal-theme-form')).toBeVisible();
    await page.fill('#pt-title', 'Despacho Jurídico E2E');
    await page.fill('#pt-tagline', 'Defensa legal cifrada y transparente');
    await page.fill('#pt-footer', '© 2026 Despacho Jurídico E2E');
    await page.selectOption('#pt-client-btn-enabled', 'true');
    await page.fill('#pt-client-btn-text', 'Área de Clientes');
    await page.locator('#portal-theme-form button[type="submit"]').click();

    // Volver a Páginas y crear / editar la página de inicio ("/")
    await page.click('[data-psec="pages"]');
    await expect(page.locator('#portal-pages-list')).toBeVisible();
    const homeRow = page.locator('#portal-pages-list tr', { has: page.locator('code', { hasText: /^\/$/ }) });
    if (await homeRow.count() > 0) {
      await homeRow.locator('button', { hasText: /Editar/i }).click();
    } else {
      await page.click('#btn-portal-new-page');
    }
    await expect(page.locator('#portal-page-editor')).toBeVisible();
    await page.fill('#pe-slug', '/');
    await page.fill('#pe-title', 'Inicio Despacho E2E');
    await page.fill('#pe-desc', 'Web corporativa generada en prueba E2E');
    await page.selectOption('#pe-mode', 'html');
    await page.fill(
      '#pe-body-html',
      '<section class="hero"><h1>Bienvenidos al Despacho Jurídico E2E</h1><p>Servicios legales integrales.</p><a href="/clientes">Acceder al Área de Clientes</a></section>',
    );
    await page.check('#pe-published');
    await page.check('#pe-nav');
    const savePageResp = page.waitForResponse((r) => r.url().includes('/api/portal/site/pages') && r.request().method() === 'POST', { timeout: 15_000 });
    await page.click('#pe-save');
    const resp = await savePageResp;
    if (!resp.ok()) {
      throw new Error(`POST /api/portal/site/pages devolvió ${resp.status()}: ${await resp.text().catch(() => '')}`);
    }
    await expect(page.locator('#portal-page-editor')).toBeHidden({ timeout: 15_000 });

    // 1b. Crear página "/servicios" usando el Constructor Visual por Bloques
    await page.click('#btn-portal-new-page');
    await expect(page.locator('#portal-page-editor')).toBeVisible();
    await page.fill('#pe-slug', '/servicios');
    await page.fill('#pe-title', 'Servicios');
    await page.selectOption('#pe-mode', 'blocks');
    await page.locator('button[data-dv-args=\'["hero"]\']').click();
    await page.locator('button[data-dv-args=\'["cta"]\']').click();
    await page.check('#pe-published');
    await page.check('#pe-nav');
    await page.click('#pe-save');
    await expect(page.locator('#portal-page-editor')).toBeHidden({ timeout: 15_000 });

    // 2. Crear cuenta de cliente vinculada a /despacho/Expediente_2026_001 con permiso de subida
    await page.click('[data-psec="clients"]');
    await expect(page.locator('#portal-sec-clients')).toBeVisible();

    // Preparar manejador de los diálogos nativos prompt/confirm de portal.js
    const dialogAnswers = ['cliente.e2e', 'Cliente Prueba S.L.'];
    page.on('dialog', async (dialog) => {
      if (dialog.type() === 'prompt') {
        await dialog.accept(dialogAnswers.shift() || '');
      } else if (dialog.type() === 'confirm') {
        await dialog.accept(); // Aceptar permiso rw_upload (Ver y subir archivos)
      }
    });

    await page.click('#btn-portal-new-client');
    await expect(page.locator('#folder-picker-modal')).toBeVisible();
    await page.locator('#fpick-tree', { hasText: 'Expediente_2026_001' }).getByText('Expediente_2026_001').click();
    await page.click('#fpick-confirm');

    // Capturar contraseña generada del banner
    const pwBanner = page.locator('#portal-new-client-pw-banner');
    await expect(pwBanner).toBeVisible({ timeout: 15_000 });
    const bannerText = (await pwBanner.textContent()) || '';
    const match = bannerText.match(/Contraseña generada:\s*([^\s]+)/);
    expect(match?.[1]).toBeTruthy();
    const clientPassword = match[1];
    saveState({ clientUser: 'cliente.e2e', clientPassword });

    // 2b. Verificar aviso de carpeta compartida con cliente en Drive (/despacho/Expediente_2026_001)
    await page.click('#tab-files');
    await page.click('[data-fscope="despacho"]');
    await page.locator('#files-tbody', { hasText: 'Expediente_2026_001' }).getByText('Expediente_2026_001').click();
    await expect(page.locator('#shared-client-banner')).toBeVisible({ timeout: 10_000 });

    // 3. Verificar que la Web Base Pública (:8090) y /servicios se ven correctamente
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText('Despacho Jurídico E2E');
    await expect(page.locator('body')).toContainText('Bienvenidos al Despacho Jurídico E2E');
    await expect(page.locator('body')).toContainText('Área de Clientes');
    await page.goto(`${PORTAL_URL}/servicios`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText('Servicios');

    // 4. Verificar que la Web Pública sigue visible incluso con la bóveda bloqueada
    const adminResp = await page.request.post(`${ADMIN_URL}/api/admin/lock`);
    expect(adminResp.ok()).toBeTruthy();
    await page.goto(PORTAL_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText('Bienvenidos al Despacho Jurídico E2E');

    // 4b. Verificar que endpoints privados rechazan acceso sin sesión (401)
    const unauthClient = await page.request.get(`${CLIENT_URL}/portal/api/client/files?path=/`);
    expect(unauthClient.status()).toBe(401);

    // 5. Probar el Portal de Clientes (:8091/clientes)
    await page.goto(`${CLIENT_URL}/clientes`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-login')).toBeVisible();
    await page.fill('#c-user', 'cliente.e2e');
    await page.fill('#c-pass', clientPassword);
    await page.locator('#login-form button[type="submit"]').click();

    await expect(page.locator('#view-app')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#app-perm-pill')).toContainText(/subir|lectura/i);
    await expect(page.locator('#files-tbody')).toContainText('demanda_prueba.txt');
    // Confirmar jaula: no ve carpetas vecinas
    await expect(page.locator('#files-tbody')).not.toContainText('Expediente_Archivo_Frio');

    // Descargar archivo existente desde el portal de clientes
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#files-tbody tr', { hasText: 'demanda_prueba.txt' }).locator('a, button', { hasText: /Descargar/i }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('demanda_prueba.txt');

    // Subir archivo nuevo desde el portal de clientes
    const clientFile = path.resolve('/tmp', 'poder_notarial_cliente.txt');
    fs.writeFileSync(clientFile, 'Documento subido por el cliente desde el Portal E2E.\n');
    await page.setInputFiles('#file-input', clientFile);
    await expect(page.locator('#files-tbody')).toContainText('poder_notarial_cliente.txt', { timeout: 20_000 });

    // Intentar subir exactamente el mismo archivo para verificar detección de duplicado (409)
    await page.setInputFiles('#file-input', clientFile);
    await expect(page.locator('#app-msg')).toContainText(/duplicad|existe|409|idéntic/i, { timeout: 15_000 });
  });
});
