import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import * as OTPAuth from 'otpauth';
import { expect } from '@playwright/test';

export const ADMIN_URL = process.env.DV_ADMIN_URL || 'http://127.0.0.1:8000';
export const WORKSPACE_URL = process.env.DV_WORKSPACE_URL || 'http://127.0.0.1:8080';
export const PORTAL_URL = process.env.DV_PORTAL_URL || 'http://127.0.0.1:8090';
export const CLIENT_URL = process.env.DV_CLIENT_URL || 'http://127.0.0.1:8091';

export const MASTER_PASS = 'ClaveMaestraSuperSegura2026!';
export const MASTER_PASS_ROTATED = 'NuevaClaveMaestraRotada2026!';
export const USER_PASS = 'DespachoPass123!';

export const S3_CONFIG = {
  endpoint: process.env.MINIO_ENDPOINT || 'http://127.0.0.1:9000',
  region: 'us-east-1',
  bucket: 'despachovault-test',
  coldBucket: 'despachovault-cold',
  accessKey: process.env.MINIO_ROOT_USER || 'minioadmin',
  secretKey: process.env.MINIO_ROOT_PASSWORD || 'minioadmin123',
};

const STATE_FILE = path.resolve(process.cwd(), '.state.json');

export function loadState() {
  if (!fs.existsSync(STATE_FILE)) return {};
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

export function saveState(patch) {
  const current = loadState();
  const next = { ...current, ...patch };
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
  return next;
}

export function generateTOTP(secret) {
  const totp = new OTPAuth.TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret.trim().replace(/\s+/g, '')),
  });
  return totp.generate();
}

export async function getFreshTOTP(username, secret) {
  const state = loadState();
  const used = state.lastTotpStep || {};
  let nowSec = Math.floor(Date.now() / 1000);
  let step = Math.floor(nowSec / 30);

  if (used[username] === step) {
    const waitMs = (30 - (nowSec % 30)) * 1000 + 1000;
    await new Promise((r) => setTimeout(r, waitMs));
    nowSec = Math.floor(Date.now() / 1000);
    step = Math.floor(nowSec / 30);
  }

  saveState({ lastTotpStep: { ...used, [username]: step } });
  return generateTOTP(secret);
}

export async function loginWorkspace(page, username, password, totpSecret) {
  await page.goto(WORKSPACE_URL, { waitUntil: 'domcontentloaded' });

  // Esperar a cualquiera de las vistas iniciales realmente visibles (sin clase .hidden)
  await expect(
    page.locator('#login-view:not(.hidden), #vault-locked-view:not(.hidden), #vault-init-pending-view:not(.hidden), #app-view:not(.hidden)').first()
  ).toBeVisible({ timeout: 15_000 });

  if (await page.locator('#app-view').isVisible()) {
    const current = (await page.locator('#whoami-label').textContent())?.trim();
    if (current === username) return;
    await logoutWorkspace(page);
  }

  if (await page.locator('#vault-init-pending-view').isVisible()) {
    const msg = await page.locator('#vault-pending-msg').textContent();
    throw new Error(`La bóveda está sin inicializar en :8080: ${msg}`);
  }

  if (await page.locator('#vault-locked-view').isVisible()) {
    const unlockCode = await getFreshTOTP(username, totpSecret);
    await page.fill('#unlock-user', username);
    await page.fill('#unlock-pass', password);
    await page.fill('#unlock-totp', unlockCode);
    await page.fill('#unlock-master', MASTER_PASS);
    await page.click('#btn-unlock-submit');
    await expect(
      page.locator('#login-view:not(.hidden), #app-view:not(.hidden)').first()
    ).toBeVisible({ timeout: 15_000 });
    if (await page.locator('#app-view').isVisible()) return;
  }

  await expect(page.locator('#login-view')).toBeVisible();
  const loginCode = await getFreshTOTP(username, totpSecret);
  await page.fill('#login-user', username);
  await page.fill('#login-pass', password);
  await page.fill('#login-totp', loginCode);

  const loginRespPromise = page.waitForResponse((r) => r.url().includes('/api/login'), { timeout: 10_000 }).catch(() => null);
  await page.click('#btn-login-submit');
  const loginResp = await loginRespPromise;

  if (loginResp && !loginResp.ok()) {
    const body = await loginResp.text().catch(() => '');
    throw new Error(`POST /api/login devolvió ${loginResp.status()}: ${body}`);
  }

  // Esperar a #app-view o fallo rápido si #login-err muestra texto
  await Promise.race([
    page.locator('#app-view').waitFor({ state: 'visible', timeout: 15_000 }),
    page.waitForFunction(() => {
      const el = document.getElementById('login-err');
      return el && el.textContent && el.textContent.trim().length > 0;
    }, null, { timeout: 15_000 }).then(async () => {
      const err = await page.locator('#login-err').textContent();
      throw new Error(`Error en #login-err al iniciar sesión como ${username}: ${err}`);
    }),
  ]);

  await expect(page.locator('#whoami-label')).toContainText(username);
}

export async function logoutWorkspace(page) {
  await page.click('#btn-logout');
  await expect(page.locator('#login-view')).toBeVisible();
}

export function runShell(cmd) {
  return execSync(cmd, { encoding: 'utf8', stdio: 'pipe' });
}
