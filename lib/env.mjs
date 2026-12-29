import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

let loaded = false;

/**
 * Lightweight zero-dependency .env loader for local Node execution.
 * On Vercel / cloud hosts, process.env is already injected and never overwritten.
 */
export function loadEnv() {
  if (loaded) return;
  loaded = true;

  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(PROJECT_ROOT, filename);
    if (!fs.existsSync(filePath)) continue;

    let raw = '';
    try {
      raw = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;

      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();

      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

export function getConfig() {
  loadEnv();
  return {
    owner: (process.env.GITHUB_OWNER || 'ZHAZHA1129').trim(),
    repo: (process.env.GITHUB_REPO || 'yggdrasil-severed-protocol').trim(),
    branch: (process.env.GITHUB_BRANCH || 'main').trim(),
    token: (process.env.GITHUB_TOKEN || '').trim(),
    siteTitle: (process.env.SITE_TITLE || '').trim(),
    webhookSecret: (process.env.GITHUB_WEBHOOK_SECRET || '').trim(),
    port: Number.parseInt(process.env.PORT || '3000', 10) || 3000,
  };
}
