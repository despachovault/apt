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

export async function loginWorkspace(page, username, password, totpSecret) {
  await page.goto(WORKSPACE_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#login-view')).toBeVisible();
  await page.fill('#login-user', username);
  await page.fill('#login-pass', password);
  await page.fill('#login-totp', generateTOTP(totpSecret));
  await page.click('#btn-login-submit');
  await expect(page.locator('#app-view')).toBeVisible();
  await expect(page.locator('#whoami-label')).toContainText(username);
}

export async function logoutWorkspace(page) {
  await page.click('#btn-logout');
  await expect(page.locator('#login-view')).toBeVisible();
}

export function runShell(cmd) {
  return execSync(cmd, { encoding: 'utf8', stdio: 'pipe' });
}
