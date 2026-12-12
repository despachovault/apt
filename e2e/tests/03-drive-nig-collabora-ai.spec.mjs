import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { USER_PASS, loadState, loginWorkspace } from './helpers.mjs';

test.describe('03 - Drive (/despacho/ y personal), NIG, Collabora WOPI, Búsqueda e IA', () => {
  test('Crea carpetas, sube archivos, edita en Collabora WOPI, prueba papelera, búsqueda e IA', async ({ page }) => {
    const { totpSecrets } = loadState();
    await loginWorkspace(page, 'ana', USER_PASS, totpSecrets.ana);

    // 1. Navegar a /despacho/ (carpeta compartida del despacho)
    await page.locator('.nav-item', { hasText: /despacho/i }).first().click();

    // Crear carpeta "Expediente_2026_001" dentro de /despacho/
    await page.click('#btn-new-menu');
    await page.click('#menu-new-folder');
    await expect(page.locator('#prompt-modal')).toBeVisible();
    await page.fill('#prompt-input', 'Expediente_2026_001');
    await page.click('#prompt-ok');
    await expect(page.locator('#files-tbody')).toContainText('Expediente_2026_001');

    // Crear segunda carpeta "Expediente_Archivo_Frio" para congelar en el test 06
    await page.click('#btn-new-menu');
    await page.click('#menu-new-folder');
    await page.fill('#prompt-input', 'Expediente_Archivo_Frio');
    await page.click('#prompt-ok');
    await expect(page.locator('#files-tbody')).toContainText('Expediente_Archivo_Frio');

    // Entrar en Expediente_2026_001
    await page.locator('#files-tbody tr', { hasText: 'Expediente_2026_001' }).dblclick().catch(async () => {
      await page.locator('#files-tbody', { hasText: 'Expediente_2026_001' }).getByText('Expediente_2026_001').click();
    });
    await expect(page.locator('#breadcrumbs')).toContainText('Expediente_2026_001');

    // 2. Subir un archivo de texto real
    const tmpFile = path.resolve('/tmp', 'demanda_prueba.txt');
    fs.writeFileSync(tmpFile, 'DEMANDA ORDINARIA E2E\nNIG: 28079-42-1-2026-0001234\nPlazo vencimiento: 15 días hábiles.\n');

    await page.setInputFiles('#file-picker', tmpFile);
    await expect(page.locator('#files-tbody')).toContainText('demanda_prueba.txt', { timeout: 20_000 });

    // 2b. Subir segunda versión del mismo archivo para validar versionado
    fs.writeFileSync(tmpFile, 'DEMANDA ORDINARIA E2E (v2)\nNIG: 28079-42-1-2026-0001234\nActualización de prueba.\n');
    await page.setInputFiles('#file-picker', tmpFile);
    await expect(page.locator('#files-tbody')).toContainText('demanda_prueba.txt', { timeout: 20_000 });

    // 2c. Subir archivo temporal, enviarlo a la Papelera y restaurarlo
    const trashFile = path.resolve('/tmp', 'borrame_e2e.txt');
    fs.writeFileSync(trashFile, 'Archivo temporal para probar papelera y restauración.\n');
    await page.setInputFiles('#file-picker', trashFile);
    await expect(page.locator('#files-tbody')).toContainText('borrame_e2e.txt', { timeout: 20_000 });

    await page.locator('#files-tbody tr', { hasText: 'borrame_e2e.txt' }).click({ button: 'right' });
    await page.locator('#ctx-menu button, #ctx-menu .ctx-item', { hasText: /Eliminar|Papelera/i }).first().click();
    if (await page.locator('#confirm-modal').isVisible()) {
      await page.click('#confirm-ok');
    }
    await expect(page.locator('#files-tbody')).not.toContainText('borrame_e2e.txt', { timeout: 15_000 });

    await page.locator('.nav-item', { hasText: /Papelera/i }).first().click();
    await expect(page.locator('#trash-table')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#trash-tbody')).toContainText('borrame_e2e.txt');
    await page.locator('#trash-tbody tr', { hasText: 'borrame_e2e.txt' }).locator('button', { hasText: /Restaurar/i }).click();
    await expect(page.locator('#trash-tbody')).not.toContainText('borrame_e2e.txt', { timeout: 15_000 });

    // Volver a /despacho/Expediente_2026_001 y confirmar que borrame_e2e.txt fue restaurado
    await page.locator('.nav-item', { hasText: /despacho/i }).first().click();
    await page.locator('#files-tbody', { hasText: 'Expediente_2026_001' }).getByText('Expediente_2026_001').click();
    await expect(page.locator('#files-tbody')).toContainText('borrame_e2e.txt', { timeout: 15_000 });

    // 3. Probar cambio de vista Lista <-> Cuadrícula
    await page.click('#btn-view-grid');
    await expect(page.locator('#files-grid')).toBeVisible();
    await expect(page.locator('#files-grid')).toContainText('demanda_prueba.txt');
    await page.click('#btn-view-list');
    await expect(page.locator('#files-table')).toBeVisible();

    // 4. Crear documento Word (.docx) y comprobar lanzamiento en Collabora Online (WOPI)
    await page.click('#btn-new-menu');
    await page.click('#menu-new-docx');
    await expect(page.locator('#prompt-modal')).toBeVisible();
    await page.fill('#prompt-input', 'escrito_prueba.docx');
    await page.click('#prompt-ok');

    await expect(page.locator('#preview-modal')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#preview-title')).toContainText('escrito_prueba.docx');
    await expect(page.locator('iframe[name="wopi-frame"]')).toBeVisible({ timeout: 20_000 });
    await page.click('#preview-close');
    await expect(page.locator('#preview-modal')).toBeHidden();

    // 5. Subir un archivo también a Expediente_Archivo_Frio para el test de Archivo Frío
    await page.locator('#breadcrumbs button', { hasText: /despacho/i }).first().click();
    await page.locator('#files-tbody', { hasText: 'Expediente_Archivo_Frio' }).getByText('Expediente_Archivo_Frio').click();
    await expect(page.locator('#breadcrumbs')).toContainText('Expediente_Archivo_Frio');
    const coldFile = path.resolve('/tmp', 'sentencia_firme.txt');
    fs.writeFileSync(coldFile, 'SENTENCIA FIRME E2E - EXPEDIENTE CERRADO PARA ARCHIVO HISTÓRICO EN FRÍO.\n');
    await page.setInputFiles('#file-picker', coldFile);
    await expect(page.locator('#files-tbody')).toContainText('sentencia_firme.txt', { timeout: 20_000 });

    // 6. Probar Búsqueda global
    await page.fill('#search-input', 'demanda_prueba');
    await expect(page.locator('#global-search-results')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#global-search-results')).toContainText('demanda_prueba.txt');
    await page.keyboard.press('Escape');

    // 7. Probar Asistente IA (Mock OpenAI local)
    await page.click('#btn-open-ai');
    await expect(page.locator('#ai-assistant-modal')).toBeVisible();
    await page.fill('#ai-question-input', '¿Qué indica la demanda de prueba?');
    await page.click('#ai-submit-btn');
    await expect(page.locator('#ai-answer-box')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#ai-answer-text')).toContainText(/Resumen simulado E2E/i);
    await page.click('#ai-close');

    // 8. Probar Mi Actividad (auditoría del usuario) y cambio de tema
    await page.click('#btn-my-audit');
    await expect(page.locator('#my-audit-modal')).toBeVisible();
    await expect(page.locator('#my-audit-tbody')).not.toBeEmpty();
    await page.click('#my-audit-close');

    await page.click('#btn-theme-toggle');
  });
});
