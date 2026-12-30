import crypto from 'node:crypto';
import { getConfig } from './env.mjs';

const GITHUB_API = 'https://api.github.com';
const HEAD_TTL_MS = 10_000; // Re-check latest commit SHA every 10s (with ETag 304)
const MAX_CACHE_ENTRIES = 250;

// In-memory cache (shared across requests in Node server and warm Serverless instances)
const cache = {
  headCheckedAt: 0,
  headData: null,
  headEtag: null,
  repoMeta: null,
  repoMetaEtag: null,
  byKey: new Map(), // key -> { value, createdAt }
};

export function clearSyncCache() {
  cache.headCheckedAt = 0;
  cache.headData = null;
  cache.headEtag = null;
  cache.repoMeta = null;
  cache.repoMetaEtag = null;
  cache.byKey.clear();
}

function setCached(key, value) {
  if (cache.byKey.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.byKey.keys().next().value;
    if (oldestKey !== undefined) cache.byKey.delete(oldestKey);
  }
  cache.byKey.set(key, { value, createdAt: Date.now() });
}

function getCached(key, maxAgeMs = 30 * 60 * 1000) {
  const entry = cache.byKey.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > maxAgeMs) {
    cache.byKey.delete(key);
    return null;
  }
  return entry.value;
}

export class GitHubApiError extends Error {
  constructor(message, status = 500, code = 'GITHUB_ERROR', details = null) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isValidCommitSha(ref) {
  return typeof ref === 'string' && /^[0-9a-f]{40}$/i.test(ref);
}

export function sanitizeRepoPath(inputPath) {
  if (typeof inputPath !== 'string') {
    throw new GitHubApiError('缺少檔案路徑參數', 400, 'INVALID_PATH');
  }
  const normalized = inputPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.includes('\0')) {
    throw new GitHubApiError('無效的檔案路徑', 400, 'INVALID_PATH');
  }
  const segments = normalized.split('/');
  if (segments.some((s) => s === '..' || s === '.' || s === '')) {
    throw new GitHubApiError('不允許的相對路徑操作', 400, 'INVALID_PATH');
  }
  return normalized;
}

function encodePathSegments(repoPath) {
  return repoPath.split('/').map(encodeURIComponent).join('/');
}

async function githubFetch(endpoint, { etag = null, accept = 'application/vnd.github+json', raw = false } = {}) {
  const cfg = getConfig();
  const headers = {
    'Accept': accept,
    'User-Agent': 'yggdrasil-project-viewer/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  if (cfg.token) {
    headers['Authorization'] = `Bearer ${cfg.token}`;
  }
  if (etag) {
    headers['If-None-Match'] = etag;
  }

  const url = `${GITHUB_API}${endpoint}`;
  let response;
  try {
    response = await fetch(url, { headers });
  } catch (err) {
    throw new GitHubApiError('無法連線至 GitHub API，請檢查網路狀態', 502, 'NETWORK_ERROR');
  }

  if (response.status === 304) {
    return { notModified: true, status: 304, etag: response.headers.get('etag') || etag, data: null };
  }

  if (!response.ok) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    let apiMessage = '';
    try {
      const errBody = await response.json();
      apiMessage = errBody?.message || '';
    } catch {
      apiMessage = response.statusText || '';
    }

    if (response.status === 404 && !cfg.token) {
      throw new GitHubApiError(
        '找不到專案或此儲存庫為私人專案，請先在伺服器設定 GITHUB_TOKEN 環境變數。',
        401,
        'TOKEN_REQUIRED',
        { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch }
      );
    }
    if (response.status === 401) {
      throw new GitHubApiError(
        'GITHUB_TOKEN 無效或已過期，請更新伺服器環境變數中的 GitHub Token。',
        401,
        'INVALID_TOKEN',
        { owner: cfg.owner, repo: cfg.repo }
      );
    }
    if (response.status === 403 && remaining === '0') {
      throw new GitHubApiError(
        '已達 GitHub API 速率限制，請稍後再試或設定 GITHUB_TOKEN 以提升配額。',
        429,
        'RATE_LIMITED',
        { resetAt: reset ? new Date(Number(reset) * 1000).toISOString() : null }
      );
    }
    if (response.status === 403) {
      throw new GitHubApiError(
        `GitHub Token 權限不足（${apiMessage || 'Forbidden'}），請確認已授予 Contents: Read-only 權限。`,
        403,
        'FORBIDDEN',
        { owner: cfg.owner, repo: cfg.repo }
      );
    }
    if (response.status === 404) {
      throw new GitHubApiError(
        `找不到目標資源（${apiMessage || 'Not Found'}）`,
        404,
        'NOT_FOUND'
      );
    }

    throw new GitHubApiError(
      `GitHub API 錯誤 (${response.status}): ${apiMessage || 'Unknown error'}`,
      response.status,
      'GITHUB_ERROR'
    );
  }

  const nextEtag = response.headers.get('etag');
  const rateLimit = {
    remaining: response.headers.get('x-ratelimit-remaining'),
    limit: response.headers.get('x-ratelimit-limit'),
  };

  if (raw) {
    const arrayBuffer = await response.arrayBuffer();
    return {
      notModified: false,
      status: response.status,
      etag: nextEtag,
      rateLimit,
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      data: Buffer.from(arrayBuffer),
    };
  }

  const data = await response.json();
  return { notModified: false, status: response.status, etag: nextEtag, rateLimit, data };
}

export async function getSyncStatus({ force = false } = {}) {
  const cfg = getConfig();
  const now = Date.now();

  if (!force && cache.headData && now - cache.headCheckedAt < HEAD_TTL_MS) {
    return {
      ...cache.headData,
      cached: true,
      checkedAt: new Date(cache.headCheckedAt).toISOString(),
    };
  }

  const repoPath = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;

  // 1. Fetch repository metadata (with ETag)
  const repoRes = await githubFetch(repoPath, {
    etag: force ? null : cache.repoMetaEtag,
  });
  if (!repoRes.notModified) {
    cache.repoMeta = repoRes.data;
    cache.repoMetaEtag = repoRes.etag;
  }
  const repo = cache.repoMeta;
  const activeBranch = cfg.branch || repo?.default_branch || 'main';

  // 2. Fetch latest commit on branch (with ETag so unchanged polls cost 0 rate limit)
  const commitRes = await githubFetch(
    `${repoPath}/commits/${encodeURIComponent(activeBranch)}`,
    { etag: force ? null : cache.headEtag }
  );

  let latestCommit;
  if (commitRes.notModified && cache.headData) {
    latestCommit = cache.headData.latestCommit;
  } else {
    const c = commitRes.data;
    latestCommit = {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.commit?.message || '',
      headline: (c.commit?.message || '').split('\n')[0],
      authorName: c.commit?.author?.name || c.author?.login || 'Unknown',
      authorLogin: c.author?.login || null,
      authorAvatar: c.author?.avatar_url || null,
      date: c.commit?.author?.date || c.commit?.committer?.date || null,
    };
    cache.headEtag = commitRes.etag;

    // If HEAD SHA changed, clear stale branch-scoped entries
    if (cache.headData && cache.headData.latestCommit?.sha !== latestCommit.sha) {
      cache.byKey.clear();
    }
  }

  cache.headCheckedAt = now;
  cache.headData = {
    siteTitle: cfg.siteTitle || repo.name,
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
    latestCommit,
    syncedAt: new Date(now).toISOString(),
  };

  return {
    ...cache.headData,
    cached: false,
    checkedAt: new Date(now).toISOString(),
  };
}

export async function getRepoTree({ ref = null, force = false } = {}) {
  const cfg = getConfig();
  let resolvedRef = ref;

  if (!resolvedRef || force) {
    const status = await getSyncStatus({ force });
    resolvedRef = status.latestCommit.sha;
  }

  const cacheKey = `tree:${resolvedRef}`;
  if (!force) {
    const hit = getCached(cacheKey);
    if (hit) return hit;
  }

  const res = await githubFetch(
    `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/git/trees/${encodeURIComponent(resolvedRef)}?recursive=1`
  );

  const items = (res.data?.tree || [])
    .filter((item) => item.type === 'blob' || item.type === 'tree')
    .map((item) => ({
      path: item.path,
      type: item.type, // 'blob' | 'tree'
      size: item.size ?? 0,
      sha: item.sha,
    }));

  // Build ordered list of Markdown documents for Notion-like docs navigation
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

  const blobCount = items.filter((i) => i.type === 'blob').length;
  const result = {
    ref: resolvedRef,
    truncated: Boolean(res.data?.truncated),
    totalFiles: blobCount,
    docs,
    tree: items,
  };

  setCached(cacheKey, result);
  return result;
}

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif',
  'mp3', 'wav', 'ogg', 'flac', 'mp4', 'webm', 'mov',
  'pdf', 'zip', 'tar', 'gz', '7z', 'rar',
  'glb', 'gltf', 'fbx', 'obj', 'blend', 'psd',
  'ttf', 'otf', 'woff', 'woff2', 'exe', 'dll', 'so', 'bin',
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const MODEL_EXTENSIONS = new Set(['glb', 'gltf']);

export function guessMimeType(filePath) {
  const ext = (filePath.split('.').pop() || '').toLowerCase();
  const map = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    avif: 'image/avif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    pdf: 'application/pdf',
    glb: 'model/gltf-binary',
    gltf: 'model/gltf+json',
    json: 'application/json; charset=utf-8',
    md: 'text/markdown; charset=utf-8',
    txt: 'text/plain; charset=utf-8',
  };
  return map[ext] || 'application/octet-stream';
}

export async function getRepoFile(rawPath, { ref = null, force = false } = {}) {
  const cfg = getConfig();
  const filePath = sanitizeRepoPath(rawPath);
  let resolvedRef = ref;

  if (!resolvedRef || force) {
    const status = await getSyncStatus({ force });
    resolvedRef = status.latestCommit.sha;
  }

  const cacheKey = `file:${resolvedRef}:${filePath}`;
  if (!force) {
    const hit = getCached(cacheKey);
    if (hit) return hit;
  }

  const ext = (filePath.split('.').pop() || '').toLowerCase();
  const isImage = IMAGE_EXTENSIONS.has(ext);
  const isModel = MODEL_EXTENSIONS.has(ext);
  const isBinary = BINARY_EXTENSIONS.has(ext);

  const encodedPath = encodePathSegments(filePath);
  const res = await githubFetch(
    `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(resolvedRef)}`
  );

  const data = res.data;
  if (Array.isArray(data) || data.type !== 'file') {
    throw new GitHubApiError('目標路徑是目錄而非檔案', 400, 'IS_DIRECTORY');
  }

  let content = null;
  let tooLarge = false;

  if (isBinary) {
    content = null;
  } else if (data.encoding === 'base64' && typeof data.content === 'string') {
    const buf = Buffer.from(data.content.replace(/\n/g, ''), 'base64');
    // Detect binary bytes (null byte heuristic)
    if (buf.subarray(0, 8000).includes(0)) {
      content = null;
    } else {
      content = buf.toString('utf8');
    }
  } else if (data.size > 1_000_000) {
    tooLarge = true;
  } else {
    // Fallback raw fetch for files > 1MB or without inline base64
    const rawRes = await githubFetch(
      `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(resolvedRef)}`,
      { accept: 'application/vnd.github.raw+json', raw: true }
    );
    if (rawRes.data.subarray(0, 8000).includes(0)) {
      content = null;
    } else {
      content = rawRes.data.toString('utf8');
    }
  }

  const result = {
    ref: resolvedRef,
    path: data.path,
    name: data.name,
    sha: data.sha,
    size: data.size,
    ext,
    isMarkdown: ext === 'md' || ext === 'markdown',
    isImage,
    isModel,
    isBinary: isBinary || (content === null && !tooLarge),
    tooLarge,
    lines: typeof content === 'string' ? content.split(/\r?\n/).length : 0,
    content,
  };

  setCached(cacheKey, result);
  return result;
}

export async function getRepoRawFile(rawPath, { ref = null } = {}) {
  const cfg = getConfig();
  const filePath = sanitizeRepoPath(rawPath);
  let resolvedRef = ref;

  if (!resolvedRef) {
    const status = await getSyncStatus();
    resolvedRef = status.latestCommit.sha;
  }

  const encodedPath = encodePathSegments(filePath);
  const res = await githubFetch(
    `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(resolvedRef)}`,
    { accept: 'application/vnd.github.raw+json', raw: true }
  );

  return {
    ref: resolvedRef,
    path: filePath,
    contentType: guessMimeType(filePath),
    buffer: res.data,
  };
}

export async function getRepoCommits({ ref = null, limit = 25, force = false } = {}) {
  const cfg = getConfig();
  const perPage = Math.min(Math.max(Number(limit) || 25, 1), 50);
  let resolvedRef = ref;

  if (!resolvedRef || force) {
    const status = await getSyncStatus({ force });
    resolvedRef = status.latestCommit.sha;
  }

  const cacheKey = `commits:${resolvedRef}:${perPage}`;
  if (!force) {
    const hit = getCached(cacheKey, 10 * 60 * 1000);
    if (hit) return hit;
  }

  const res = await githubFetch(
    `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/commits?sha=${encodeURIComponent(resolvedRef)}&per_page=${perPage}`
  );

  const commits = (res.data || []).map((c) => {
    const fullMsg = c.commit?.message || '';
    const [headline, ...rest] = fullMsg.split('\n');
    const body = rest.join('\n').trim();
    return {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      headline,
      body,
      authorName: c.commit?.author?.name || c.author?.login || 'Unknown',
      authorLogin: c.author?.login || null,
      authorAvatar: c.author?.avatar_url || null,
      date: c.commit?.author?.date || c.commit?.committer?.date || null,
    };
  });

  const result = { ref: resolvedRef, commits };
  setCached(cacheKey, result);
  return result;
}

export function verifyWebhookSignature(rawBodyBuffer, signatureHeader) {
  const { webhookSecret } = getConfig();
  if (!webhookSecret) return { verified: true, configured: false };
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { verified: false, configured: true };
  }
  const expected = 'sha256=' + crypto.createHmac('sha256', webhookSecret).update(rawBodyBuffer).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader, 'utf8');
  if (a.length !== b.length) return { verified: false, configured: true };
  return { verified: crypto.timingSafeEqual(a, b), configured: true };
}

export function parseQuery(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  return Object.fromEntries(url.searchParams.entries());
}

export function sendJson(res, statusCode, payload, cacheControl = 'no-store') {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(body);
}

export function handleApiError(res, err) {
  if (err instanceof GitHubApiError) {
    return sendJson(res, err.status, {
      error: err.message,
      code: err.code,
      details: err.details || undefined,
    });
  }
  console.error('[API Error]', err);
  return sendJson(res, 500, {
    error: '伺服器內部錯誤，請稍後再試。',
    code: 'INTERNAL_ERROR',
  });
}
