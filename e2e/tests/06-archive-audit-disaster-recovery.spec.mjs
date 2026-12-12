import { test, expect } from '@playwright/test';
import {
  ADMIN_URL,
  MASTER_PASS,
  MASTER_PASS_ROTATED,
  USER_PASS,
  loadState,
  getFreshTOTP,
  loginWorkspace,
  runShell,
} from './helpers.mjs';

test.describe('06 - Archivo Frío, Auditoría Criptográfica, Rotación de Clave y Reconstrucción S3', () => {
  test('Congela expediente en Archivo Frío, verifica auditoría, rota clave maestra y reconstruye BD desde S3', async ({ page }) => {
    const { totpSecrets } = loadState();

    // 1. Desbloquear bóveda en :8000 (se bloqueó al final del test 05 para probar web pública)
    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await page.fill('#master-pass', MASTER_PASS);
    await page.click('#btn-unlock');
    await expect(page.locator('#vault-badge')).toContainText(/desbloquead|activ|unlock/i);

    // 2. Ir a :8080 -> Archivo Frío y congelar /despacho/Expediente_Archivo_Frio
    await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);
    await page.click('#tab-archive');
    await expect(page.locator('#archive-pane')).toBeVisible();

    await page.click('#btn-archive-freeze-pick');
    await expect(page.locator('#folder-picker-modal')).toBeVisible();
    await page.locator('#fpick-tree', { hasText: 'Expediente_Archivo_Frio' }).getByText('Expediente_Archivo_Frio').click();
    await page.click('#fpick-confirm');

    await expect(page.locator('#archive-freeze-box')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#af-files-preview')).toContainText('sentencia_firme.txt');
    await page.check('#af-confirm-retire');
    await page.fill('#af-password', USER_PASS);
    await page.fill('#af-totp', await getFreshTOTP('ana', totpSecrets.ana));
    await page.click('#af-submit');

    await expect(page.locator('#archive-tbody')).toContainText('Expediente_Archivo_Frio', { timeout: 30_000 });

    // 2b. Inspeccionar Libro de Hashes sin descongelar y verificar Webhook Zero-Knowledge
    await page.locator('#archive-tbody tr', { hasText: 'Expediente_Archivo_Frio' }).locator('button', { hasText: /Libro Hashes/i }).click();
    await expect(page.locator('#preview-modal')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#preview-body')).toContainText(/SHA-256 Manifiesto/i);
    await page.click('#preview-close');

    const mockLogsResp = await page.request.get('http://127.0.0.1:11434/logs');
    const mockLogs = await mockLogsResp.text();
    expect(mockLogs).toContain('archive_webhook');

    // 3. En :8000 verificar integridad criptográfica de auditoría, exportar JSON/CSV y reconciliar S3
    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    await page.click('#btn-audit-verify');
    await expect(page.locator('#audit-verify-summary')).toContainText(/válid|ok|verificad|integridad/i, { timeout: 20_000 });

    const [auditJson] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#btn-audit-export-json'),
    ]);
    expect(auditJson.suggestedFilename()).toMatch(/\.json$/i);

    const [auditCsv] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#btn-audit-export-csv'),
    ]);
    expect(auditCsv.suggestedFilename()).toMatch(/\.csv$/i);

    await page.click('#btn-recovery-reconcile');
    await expect(page.locator('#msg')).toContainText(/reconcil|s3|ok|integridad/i, { timeout: 20_000 });

    // 4. Probar rotación de clave maestra en 2º plano
    await page.click('#btn-open-rotate-modal');
    await expect(page.locator('#rotate-modal')).toBeVisible();
    await page.fill('#rot-old-pass', MASTER_PASS);
    await page.fill('#rot-new-pass', MASTER_PASS_ROTATED);
    await page.fill('#rot-new-pass2', MASTER_PASS_ROTATED);
    await page.check('#rot-confirm-ack');
    await page.click('#rot-submit-btn');
    await expect(page.locator('#rotate-modal')).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('#vault-rotate-status')).toContainText(/Generación #2|completad|sin rotación/i, { timeout: 45_000 });

    // 5. Simular pérdida total de disco local (borrar SQLite) y reconstruir desde S3
    runShell('sudo systemctl stop despachovault');
    runShell('sudo rm -f /var/lib/despachovault/despachovault.db* /var/lib/despachovault/vault_meta.json');
    runShell('sudo systemctl start despachovault');

    await expect
      .poll(async () => {
        try {
          const r = await page.request.get(`${ADMIN_URL}/`);
          return r.status();
        } catch {
          return 0;
        }
      }, { timeout: 20_000 })
      .toBe(200);

    await page.goto(ADMIN_URL, { waitUntil: 'domcontentloaded' });
    // Reconfigurar credenciales S3 en el nodo "limpio" y desbloquear/reconstruir con la NUEVA clave maestra
    await page.fill('#s3_endpoint', 'http://127.0.0.1:9000');
    await page.fill('#s3_region', 'us-east-1');
    await page.fill('#s3_bucket', 'despachovault-test');
    await page.fill('#s3_access_key', 'minioadmin');
    await page.fill('#s3_secret_key', 'minioadmin123');
    await page.click('#btn-save-s3');

    await page.fill('#master-pass', MASTER_PASS_ROTATED);
    await page.click('#btn-unlock');
    await expect(page.locator('#vault-badge')).toContainText(/desbloquead|activ|unlock/i, { timeout: 30_000 });

    // Si no se auto-reconstruyó, pulsar reconstruir explícitamente
    if (!(await page.locator('#users-tbody').textContent())?.includes('ana')) {
      page.once('dialog', (d) => d.accept());
      await page.click('#btn-rebuild');
    }
    await expect(page.locator('#users-tbody')).toContainText('ana', { timeout: 30_000 });
    await expect(page.locator('#users-tbody')).toContainText('pepe');
  });
});
