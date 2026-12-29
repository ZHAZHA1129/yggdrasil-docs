import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from './lib/env.mjs';
import statusHandler from './api/status.js';
import treeHandler from './api/tree.js';
import fileHandler from './api/file.js';
import rawHandler from './api/raw.js';
import commitsHandler from './api/commits.js';
import webhookHandler from './api/webhook.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const API_ROUTES = {
  '/api/status': statusHandler,
  '/api/tree': treeHandler,
  '/api/file': fileHandler,
  '/api/raw': rawHandler,
  '/api/commits': commitsHandler,
  '/api/webhook': webhookHandler,
};

function serveStatic(req, res, pathname) {
  let targetPath = pathname === '/' ? '/index.html' : pathname;
  // Prevent directory traversal
  const resolved = path.resolve(PUBLIC_DIR, `.${targetPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return;
  }

  let fileToServe = resolved;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    // SPA fallback
    fileToServe = path.join(PUBLIC_DIR, 'index.html');
  }

  const ext = path.extname(fileToServe).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  fs.createReadStream(fileToServe).pipe(res);
}

const cfg = getConfig();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname.startsWith('/api/')) {
    const handler = API_ROUTES[pathname];
    if (!handler) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'API route not found', code: 'NOT_FOUND' }));
      return;
    }
    try {
      await handler(req, res);
    } catch (err) {
      console.error('[Server Error]', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
      }
    }
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(cfg.port, () => {
  console.log(`\n🚀 專案即時同步檢視器已啟動：http://localhost:${cfg.port}`);
  console.log(`📦 目標儲存庫：${cfg.owner}/${cfg.repo} (branch: ${cfg.branch})`);
  console.log(`🔑 GITHUB_TOKEN：${cfg.token ? '已設定（支援私人儲存庫即時同步）' : '尚未設定（若為私人專案，請複製 .env.example 為 .env 並填入 Token）'}\n`);
});
