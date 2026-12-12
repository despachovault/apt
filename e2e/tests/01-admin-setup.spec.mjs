import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  MASTER_PASS,
  USER_PASS,
  S3_CONFIG,
  saveState,
} from './helpers.mjs';

test.describe('01 - Consola Local (:8000): Configuración inicial completa', () => {
  test('Configura S3, Archivo Frío, bóveda, Proxy, Collabora, Correo, IA y crea usuarios con TOTP', async ({ page }) => {
    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });

    // 1. Verificar estado inicial sin inicializar / bloqueado
    await expect(page.locator('#vault-badge')).toBeVisible();
    await expect(page.locator('#vault-badge')).toContainText(/SIN INICIALIZAR|BLOQUEADA/i);

    // 2. Configurar S3 principal + Archivo Frío (MinIO local)
    await page.fill('#s3_endpoint', S3_CONFIG.endpoint);
    await page.fill('#s3_region', S3_CONFIG.region);
    await page.fill('#s3_bucket', S3_CONFIG.bucket);
    await page.fill('#s3_access_key', S3_CONFIG.accessKey);
    await page.fill('#s3_secret_key', S3_CONFIG.secretKey);

    // Abrir detalles de Archivo Frío y configurarlo apuntando al bucket frío en MinIO
    await page.locator('summary', { hasText: 'Almacenamiento Histórico en Frío' }).click();
    await page.fill('#archive_s3_endpoint', S3_CONFIG.endpoint);
    await page.fill('#archive_s3_region', S3_CONFIG.region);
    await page.fill('#archive_s3_bucket', S3_CONFIG.coldBucket);
    await page.fill('#archive_s3_prefix', 'cold-archives');
    await page.selectOption('#archive_storage_class', 'STANDARD_IA');
    await page.fill('#archive_s3_access_key', S3_CONFIG.accessKey);
    await page.fill('#archive_s3_secret_key', S3_CONFIG.secretKey);
    await page.fill('#archive_webhook_url', 'http://127.0.0.1:11434/webhook');

    await page.click('#btn-save-s3');
    await expect(page.locator('#msg')).toContainText(/guardad|ok|s3/i);

    // 3. Inicializar bóveda en RAM
    await page.fill('#master-pass', MASTER_PASS);
    await page.click('#btn-unlock');
    await expect(page.locator('#vault-badge')).toContainText(/desbloquead|activ|unlock/i);

    // 4. Configurar política de reactivación web
    await page.check('#allow_public_unlock');
    await page.click('#btn-save-vault-policy');
    await expect(page.locator('#msg')).toContainText(/política/i);

    // 5. Configurar Collabora CODE (contenedor local :9980) y probar conexión
    await page.fill('#collabora_internal_url', 'http://127.0.0.1:9980');
    await page.fill('#collabora_public_url', 'http://127.0.0.1:9980');
    await page.fill('#wopi_callback_url', 'http://127.0.0.1:8080');
    await page.click('#btn-save-collab');
    await expect(page.locator('#msg')).toContainText(/collabora|guardad/i);

    await page.click('#btn-test-collab');
    await expect(page.locator('#msg')).toContainText(/collabora|ok|conect|200|discovery/i, { timeout: 30_000 });

    // 6. Configurar Correo IMAP (GreenMail local)
    await page.fill('#imap_host', '127.0.0.1');
    await page.fill('#imap_port', '3143');
    await page.fill('#imap_user', 'despacho@despacho.local');
    await page.fill('#imap_pass', 'greenmail123');
    await page.click('#btn-save-mail');
    await expect(page.locator('#msg')).toContainText(/correo|guardad/i);
    await page.click('#btn-test-mail');
    await expect(page.locator('#msg')).toContainText(/imap|ok|conect|greenmail|brevo/i, { timeout: 20_000 });

    // 7. Configurar Proxy Inverso y verificar cabecera/IP recibida
    await page.selectOption('#proxy_trust_mode', 'loopback');
    await page.click('#btn-save-proxy');
    await expect(page.locator('#msg')).toContainText(/proxy|guardad/i);
    await page.click('#btn-check-proxy');
    await expect(page.locator('#msg')).toContainText(/127\.0\.0\.1|ip|proxy/i);

    // 8. Configurar Asistente IA (Mock OpenAI local :11434) y probar conexión
    await page.selectOption('#ai_enabled', 'true');
    await page.selectOption('#ai_privacy_mode', 'local_only');
    await page.selectOption('#ai_provider', 'openai_compat');
    await page.fill('#ai_base_url', 'http://127.0.0.1:11434/v1');
    await page.fill('#ai_model', 'mock-legal-7b');
    await page.fill('#ai_fast_model', 'mock-legal-7b');
    await page.click('#btn-save-ai');
    await expect(page.locator('#msg')).toContainText(/ia|guardad/i);

    await page.click('#btn-test-ai');
    await expect(page.locator('#msg')).toContainText(/ia|ok|conect|mock/i);

    // 9. Crear usuarios "ana" y "pepe" y capturar sus secretos TOTP reales
    const users = [
      { username: 'ana', email: 'ana@despacho.local' },
      { username: 'pepe', email: 'pepe@despacho.local' },
    ];
    const totpSecrets = {};

    for (const u of users) {
      await page.fill('#new-user', u.username);
      await page.fill('#new-email', u.email);
      await page.fill('#new-pass', USER_PASS);
      await page.click('#btn-add-user');

      // El modal QR se abre automáticamente o desde la fila de usuario
      const qrModal = page.locator('#qr-modal');
      await expect(qrModal).toBeVisible();
      const secret = (await page.locator('#qr-secret-text').textContent())?.trim();
      expect(secret).toBeTruthy();
      totpSecrets[u.username] = secret;
      await page.click('#qr-close');
      await expect(qrModal).toBeHidden();
    }

    await expect(page.locator('#users-tbody')).toContainText('ana');
    await expect(page.locator('#users-tbody')).toContainText('pepe');

    saveState({ totpSecrets });
  });
});
