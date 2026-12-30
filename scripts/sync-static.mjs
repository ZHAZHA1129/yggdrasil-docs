import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getConfig } from '../lib/env.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'public', 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif',
  'mp3', 'wav', 'ogg', 'flac', 'mp4', 'webm', 'mov',
  'pdf', 'zip', 'tar', 'gz', '7z', 'rar',
  'glb', 'gltf', 'fbx', 'obj', 'blend', 'psd',
  'ttf', 'otf', 'woff', 'woff2', 'exe', 'dll', 'so', 'bin',
]);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const MODEL_EXTENSIONS = new Set(['glb', 'gltf']);
const MAX_STATIC_FILE_BYTES = 25 * 1024 * 1024; // Allow up to 25MB assets (covers all high-fidelity PBR .glb models)

function parseCliArgs() {
  const args = process.argv.slice(2);
  let ghBin = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--gh' && args[i + 1]) {
      ghBin = args[i + 1];
      i++;
    }
  }
  return { ghBin };
}

function encodePathSegments(repoPath) {
  return repoPath.split('/').map(encodeURIComponent).join('/');
}

function runGhApi(ghBin, extraArgs, endpoint, { encoding = undefined } = {}) {
  const cleanEndpoint = endpoint.replace(/^\/+/, '');
  const [pathOnly, queryStr] = cleanEndpoint.split('?');
  const queryArgs = [];
  if (queryStr) {
    queryArgs.push('-X', 'GET');
    for (const [k, v] of new URLSearchParams(queryStr).entries()) {
      queryArgs.push('-f', `${k}=${v}`);
    }
  }
  const allArgs = ['api', ...extraArgs, ...queryArgs, pathOnly];

  if (process.platform === 'win32') {
    const quote = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const cmdLine = `"${[quote(ghBin), ...allArgs.map(quote)].join(' ')}"`;
    return execFileSync('cmd.exe', ['/d', '/s', '/c', cmdLine], {
      encoding,
      maxBuffer: 50 * 1024 * 1024,
      windowsHide: true,
      windowsVerbatimArguments: true,
    });
  }
  return execFileSync(ghBin, allArgs, {
    encoding,
    maxBuffer: 50 * 1024 * 1024,
  });
}

async function fetchJson(endpoint, { token, ghBin }) {
  if (ghBin) {
    const stdout = runGhApi(ghBin, [], endpoint, { encoding: 'utf8' });
    return JSON.parse(stdout);
  }

  const headers = {
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'yggdrasil-static-sync/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com${endpoint}`, { headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status} for ${endpoint}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

async function fetchRawBuffer(endpoint, { token, ghBin }) {
  if (ghBin) {
    return runGhApi(ghBin, ['-H', 'Accept: application/vnd.github.raw+json'], endpoint);
  }

  const headers = {
    'Accept': 'application/vnd.github.raw+json',
    'User-Agent': 'yggdrasil-static-sync/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com${endpoint}`, { headers });
  if (!res.ok) {
    throw new Error(`GitHub Raw API ${res.status} for ${endpoint}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2), 'utf8');
}

async function main() {
  const cfg = getConfig();
  const { ghBin } = parseCliArgs();
  const token = (process.env.SOURCE_REPO_TOKEN || cfg.token || '').trim();
  const allowFallback = process.env.ALLOW_SNAPSHOT_FALLBACK === '1';

  if (!token && !ghBin) {
    console.warn('⚠️ 未偵測到 SOURCE_REPO_TOKEN / GITHUB_TOKEN，略過本次同步（保留現有靜態快照）。');
    process.exit(0);
  }

  try {
    await runSync(cfg, { token, ghBin });
  } catch (err) {
    const hasSnapshot = fs.existsSync(path.join(DATA_DIR, 'status.json'));
    console.error('❌ 靜態同步失敗：', err.message || err);
    if (String(err.message || '').includes('404')) {
      console.error(
        '💡 請確認 Secrets 中的 SOURCE_REPO_TOKEN 已於 Fine-grained Token 的 Repository access 勾選 ' +
        `${cfg.owner}/${cfg.repo}，且 Contents 權限為 Read-only。`
      );
    }
    if (allowFallback && hasSnapshot) {
      console.warn('⚠️ ::warning::SOURCE_REPO_TOKEN 無法存取來源私人專案（404/401），本次 push 暫時沿用已提交的快照繼續部署網頁介面。請檢查 SOURCE_REPO_TOKEN 權限設定。');
      process.exit(0);
    }
    process.exit(1);
  }
}

async function runSync(cfg, { token, ghBin }) {

  const repoBase = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  console.log(`🔄 開始同步 ${cfg.owner}/${cfg.repo} (branch: ${cfg.branch})...`);

  // 1. Repo metadata
  const repo = await fetchJson(repoBase, { token, ghBin });
  const activeBranch = cfg.branch || repo.default_branch || 'main';

  // 2. Latest commit
  const headCommit = await fetchJson(`${repoBase}/commits/${encodeURIComponent(activeBranch)}`, { token, ghBin });
  const sha = headCommit.sha;

  // 3. Full recursive tree
  const treeRes = await fetchJson(`${repoBase}/git/trees/${encodeURIComponent(sha)}?recursive=1`, { token, ghBin });
  const items = (treeRes.tree || [])
    .filter((item) => item.type === 'blob' || item.type === 'tree')
    .map((item) => ({
      path: item.path,
      type: item.type,
      size: item.size ?? 0,
      sha: item.sha,
    }));

  const docs = items
    .filter((item) => item.type === 'blob' && /\.md$/i.test(item.path))
    .sort((a, b) => {
      if (a.path.toLowerCase() === 'readme.md') return -1;
      if (b.path.toLowerCase() === 'readme.md') return 1;
      const aInDocs = a.path.startsWith('docs/');
      const bInDocs = b.path.startsWith('docs/');
      if (aInDocs && !bInDocs) return -1;
      if (!aInDocs && bInDocs) return 1;
      return a.path.localeCompare(b.path, 'en', { numeric: true });
    });

  // 4. Recent commits
  const commitsRaw = await fetchJson(`${repoBase}/commits?sha=${encodeURIComponent(sha)}&per_page=30`, { token, ghBin });
  const commits = (commitsRaw || []).map((c) => {
    const fullMsg = c.commit?.message || '';
    const [headline, ...rest] = fullMsg.split('\n');
    return {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      headline,
      body: rest.join('\n').trim(),
      authorName: c.commit?.author?.name || c.author?.login || 'Unknown',
      authorLogin: c.author?.login || null,
      authorAvatar: c.author?.avatar_url || null,
      date: c.commit?.author?.date || c.commit?.committer?.date || null,
    };
  });

  // 5. Clean & recreate public/data/files
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(FILES_DIR, { recursive: true });

  const blobs = items.filter((item) => item.type === 'blob');
  const fileIndex = {};
  let syncedCount = 0;

  // Use 4-way concurrency for token fetches (faster sync for 40+ .glb models), sequential for local gh CLI
  const concurrency = ghBin ? 1 : 4;
  let cursor = 0;

  async function worker() {
    while (cursor < blobs.length) {
      const blob = blobs[cursor++];
      const ext = (blob.path.split('.').pop() || '').toLowerCase();
      const isImage = IMAGE_EXTENSIONS.has(ext);
      const isModel = MODEL_EXTENSIONS.has(ext);
      const isBinary = BINARY_EXTENSIONS.has(ext);

      if (blob.size > MAX_STATIC_FILE_BYTES) {
        fileIndex[blob.path] = {
          path: blob.path,
          name: blob.path.split('/').pop(),
          sha: blob.sha,
          size: blob.size,
          ext,
          isMarkdown: ext === 'md' || ext === 'markdown',
          isImage,
          isModel,
          isBinary: true,
          tooLarge: true,
          lines: 0,
          title: null,
        };
        continue;
      }

      const encodedPath = encodePathSegments(blob.path);
      let buf;
      if (blob.size === 0) {
        buf = Buffer.alloc(0);
      } else {
        buf = await fetchRawBuffer(`${repoBase}/contents/${encodedPath}?ref=${encodeURIComponent(sha)}`, { token, ghBin });
      }

      const destPath = path.join(FILES_DIR, ...blob.path.split('/'));
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, buf);

      const detectedBinary = isBinary || buf.subarray(0, 8000).includes(0);
      const textContent = detectedBinary ? '' : buf.toString('utf8');
      const lines = detectedBinary ? 0 : textContent.split(/\r?\n/).length;
      let docTitle = null;
      if (!detectedBinary && (ext === 'md' || ext === 'markdown')) {
        const h1Match = textContent.match(/^\s*#\s+(.+)$/m);
        if (h1Match) {
          docTitle = h1Match[1]
            .replace(/[*_`~]/g, '')
            .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
            .trim();
        }
      }

      fileIndex[blob.path] = {
        path: blob.path,
        name: blob.path.split('/').pop(),
        sha: blob.sha,
        size: buf.length,
        ext,
        isMarkdown: ext === 'md' || ext === 'markdown',
        isImage,
        isModel,
        isBinary: detectedBinary,
        tooLarge: false,
        lines,
        title: docTitle,
      };
      syncedCount++;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  // Attach extracted H1 titles to docs list for instant Chinese sidebar navigation
  const enrichedDocs = docs.map((d) => ({
    ...d,
    title: d.path.toLowerCase() === 'readme.md' ? null : (fileIndex[d.path]?.title || null),
  }));

  // 6. Write status.json, tree.json, commits.json
  const nowIso = new Date().toISOString();
  const statusPayload = {
    mode: 'static',
    siteTitle: cfg.siteTitle || '骸樹低語：盧恩協議 · 專案文件與程式碼庫',
    repo: {
      owner: cfg.owner,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description || '',
      isPrivate: Boolean(repo.private),
      defaultBranch: activeBranch,
      pushedAt: repo.pushed_at,
      updatedAt: repo.updated_at,
      language: repo.language,
      topics: Array.isArray(repo.topics) ? repo.topics : [],
      htmlUrl: repo.html_url,
    },
    latestCommit: {
      sha: headCommit.sha,
      shortSha: headCommit.sha.slice(0, 7),
      message: headCommit.commit?.message || '',
      headline: (headCommit.commit?.message || '').split('\n')[0],
      authorName: headCommit.commit?.author?.name || headCommit.author?.login || 'Unknown',
      authorLogin: headCommit.author?.login || null,
      authorAvatar: headCommit.author?.avatar_url || null,
      date: headCommit.commit?.author?.date || headCommit.commit?.committer?.date || null,
    },
    syncedAt: nowIso,
    checkedAt: nowIso,
  };

  writeJson(path.join(DATA_DIR, 'status.json'), statusPayload);
  writeJson(path.join(DATA_DIR, 'tree.json'), {
    ref: sha,
    truncated: Boolean(treeRes.truncated),
    totalFiles: blobs.length,
    docs: enrichedDocs,
    tree: items,
    fileIndex,
  });
  writeJson(path.join(DATA_DIR, 'commits.json'), {
    ref: sha,
    commits,
  });

  console.log(`✅ 同步完成！Commit ${sha.slice(0, 7)}｜共 ${syncedCount} 個檔案、${docs.length} 份 Markdown 文件、${commits.length} 筆 Commit 紀錄。`);
}

main().catch((err) => {
  console.error('❌ 靜態同步失敗：', err.message || err);
  process.exit(1);
});
