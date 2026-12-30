/* ==========================================================================
   Live GitHub Project Viewer (Notion × GitHub Clean UI)
   ========================================================================== */

const POLL_INTERVAL_MS = 30_000; // Auto-check GitHub for new commits every 30s

const state = {
  dataMode: null,         // 'static' (GitHub Pages ./data/) | 'api' (Node/Vercel /api/)
  status: null,           // Sync status payload
  tree: null,             // Repo tree payload
  currentSha: null,       // Active synced commit SHA
  activeTab: 'docs',      // 'docs' | 'files' | 'commits'
  route: { kind: 'doc', path: 'README.md' },
  rawMarkdownMode: false, // Toggle between rendered Markdown and raw source
  expandedFolders: new Set(['docs', 'godot_project']),
  docTitleCache: new Map(),
  searchOpen: false,
  searchQuery: '',
  searchIndex: 0,
  tocObserver: null,
  syncTimer: null,
  isSyncing: false,
  toastTimer: null,
};

const el = {
  sidebar: document.getElementById('sidebar'),
  backdrop: document.getElementById('sidebar-backdrop'),
  repoTitle: document.getElementById('repo-title'),
  repoBranch: document.getElementById('repo-branch'),
  repoVisibility: document.getElementById('repo-visibility'),
  sidebarTabs: document.getElementById('sidebar-tabs'),
  tabModelsBtn: document.getElementById('tab-models-btn'),
  docsCount: document.getElementById('docs-count'),
  modelsCount: document.getElementById('models-count'),
  filesCount: document.getElementById('files-count'),
  navDocs: document.getElementById('nav-docs-panel'),
  navModels: document.getElementById('nav-models-panel'),
  navFiles: document.getElementById('nav-files-panel'),
  sidebarSyncDot: document.getElementById('sidebar-sync-dot'),
  sidebarCommitSha: document.getElementById('sidebar-commit-sha'),
  sidebarSyncTime: document.getElementById('sidebar-sync-time'),
  syncNowBtn: document.getElementById('sync-now-btn'),
  breadcrumbs: document.getElementById('breadcrumbs'),
  liveStatusPill: document.getElementById('live-status-pill'),
  liveStatusText: document.getElementById('live-status-text'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  updateBanner: document.getElementById('update-banner'),
  updateBannerText: document.getElementById('update-banner-text'),
  updateBannerBtn: document.getElementById('update-banner-btn'),
  contentArea: document.getElementById('content-area'),
  tocRail: document.getElementById('toc-rail'),
  tocList: document.getElementById('toc-list'),
  searchModal: document.getElementById('search-modal'),
  searchInput: document.getElementById('search-input'),
  searchResults: document.getElementById('search-results'),
  toast: document.getElementById('toast'),
};

/* ---------- Theme Management ---------- */
function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const lightLink = document.getElementById('hljs-theme-light');
  const darkLink = document.getElementById('hljs-theme-dark');
  if (lightLink && darkLink) {
    lightLink.disabled = isDark;
    darkLink.disabled = !isDark;
  }
  try {
    localStorage.setItem('viewer-theme', isDark ? 'dark' : 'light');
  } catch { /* ignore */ }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('viewer-theme');
  } catch { /* ignore */ }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
}

/* ---------- Utilities ---------- */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diffSec < 30) return '剛剛';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小時前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} 天前`;
  return new Date(isoString).toLocaleDateString('zh-TW');
}

function formatDateTime(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCount(n) {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 3200);
}

function humanizeDocName(filePath) {
  if (state.docTitleCache.has(filePath)) return state.docTitleCache.get(filePath);
  const indexedTitle =
    state.tree?.docs?.find((d) => d.path === filePath)?.title ||
    state.tree?.fileIndex?.[filePath]?.title;
  if (indexedTitle && filePath.toLowerCase() !== 'readme.md') {
    return indexedTitle;
  }
  const name = filePath.split('/').pop() || filePath;
  if (name.toLowerCase() === 'readme.md') return '專案總覽 (README)';
  const base = name.replace(/\.md$/i, '');
  // Convert "01_game_design_document" -> "01 · Game Design Document"
  const numMatch = base.match(/^(\d+)[_-](.+)$/);
  if (numMatch) {
    const words = numMatch[2]
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return `${numMatch[1]} · ${words}`;
  }
  return base.replace(/[_-]+/g, ' ');
}

function resolveRelativePath(baseFilePath, relativeHref) {
  const cleanHref = relativeHref.split('#')[0].split('?')[0];
  if (!cleanHref) return baseFilePath;
  if (cleanHref.startsWith('/')) return cleanHref.replace(/^\/+/, '');
  const baseParts = baseFilePath.split('/');
  baseParts.pop();
  for (const seg of cleanHref.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') baseParts.pop();
    else baseParts.push(seg);
  }
  return baseParts.join('/');
}

function getFileLanguage(filePath) {
  const ext = (filePath.split('.').pop() || '').toLowerCase();
  const map = {
    gd: 'python',
    godot: 'ini',
    tscn: 'ini',
    tres: 'ini',
    gdshader: 'glsl',
    shader: 'glsl',
    glsl: 'glsl',
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    jsx: 'javascript',
    py: 'python',
    json: 'json',
    yml: 'yaml',
    yaml: 'yaml',
    md: 'markdown',
    html: 'xml',
    xml: 'xml',
    svg: 'xml',
    css: 'css',
    sh: 'bash',
    ps1: 'powershell',
    cs: 'csharp',
    cpp: 'cpp',
    c: 'c',
    h: 'cpp',
    rs: 'rust',
    go: 'go',
    sql: 'sql',
    toml: 'ini',
    gitignore: 'plaintext',
  };
  return map[ext] || null;
}

/* ---------- Dual-Mode Data Client (GitHub Pages Static + Node/Vercel Live API) ---------- */
function encodePathSegments(repoPath) {
  return repoPath.split('/').map(encodeURIComponent).join('/');
}

function getRawFileUrl(filePath, { download = false } = {}) {
  if (state.dataMode === 'static') {
    const v = state.currentSha ? `?v=${encodeURIComponent(state.currentSha)}` : '';
    return `./data/files/${encodePathSegments(filePath)}${v}`;
  }
  const refParam = state.currentSha ? `&ref=${encodeURIComponent(state.currentSha)}` : '';
  return `/api/raw?path=${encodeURIComponent(filePath)}${refParam}${download ? '&download=1' : ''}`;
}

async function apiGet(path) {
  const res = await fetch(path, { headers: { Accept: 'application/json' } });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code || 'API_ERROR';
    err.details = data.details || null;
    throw err;
  }
  return data;
}

async function fetchStatus(force = false) {
  // Auto-detect static GitHub Pages snapshot first
  if (state.dataMode === null || state.dataMode === 'static') {
    try {
      const res = await fetch(`./data/status.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.repo && data.latestCommit) {
          state.dataMode = 'static';
          return { ...data, checkedAt: new Date().toISOString() };
        }
      }
    } catch {
      if (state.dataMode === 'static') {
        throw new Error('無法讀取靜態同步資料（./data/status.json）');
      }
    }
    if (state.dataMode === 'static') {
      throw new Error('無法讀取靜態同步資料（./data/status.json）');
    }
    state.dataMode = 'api';
  }
  return apiGet(`/api/status${force ? '?force=1' : ''}`);
}

async function fetchTree(ref, force = false) {
  if (state.dataMode === 'static') {
    const res = await fetch(`./data/tree.json?v=${encodeURIComponent(ref || Date.now())}`, {
      cache: force ? 'no-store' : 'default',
    });
    if (!res.ok) throw new Error('無法載入專案檔案樹（./data/tree.json）');
    return res.json();
  }
  const forceQuery = force ? '&force=1' : '';
  return apiGet(`/api/tree?ref=${encodeURIComponent(ref || '')}${forceQuery}`);
}

async function fetchCommits(ref, force = false) {
  if (state.dataMode === 'static') {
    const res = await fetch(`./data/commits.json?v=${encodeURIComponent(ref || Date.now())}`, {
      cache: force ? 'no-store' : 'default',
    });
    if (!res.ok) throw new Error('無法載入提交紀錄（./data/commits.json）');
    return res.json();
  }
  const refQuery = ref ? `&ref=${encodeURIComponent(ref)}` : '';
  const forceQuery = force ? '&force=1' : '';
  return apiGet(`/api/commits?limit=30${refQuery}${forceQuery}`);
}

async function fetchFile(filePath, ref, force = false) {
  if (state.dataMode === 'static') {
    const meta = state.tree?.fileIndex?.[filePath] || {
      path: filePath,
      name: filePath.split('/').pop() || filePath,
      size: 0,
      ext: (filePath.split('.').pop() || '').toLowerCase(),
      isMarkdown: /\.md$/i.test(filePath),
      isImage: /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(filePath),
      isBinary: false,
      tooLarge: false,
      lines: 0,
    };

    if (meta.isBinary || meta.tooLarge) {
      return { ...meta, ref, content: null };
    }

    const url = `./data/files/${encodePathSegments(filePath)}?v=${encodeURIComponent(ref || Date.now())}`;
    const res = await fetch(url, { cache: force ? 'no-store' : 'default' });
    if (!res.ok) {
      throw new Error(`找不到檔案：${filePath}`);
    }
    const content = await res.text();
    return {
      ...meta,
      ref,
      content,
      lines: content.split(/\r?\n/).length,
    };
  }

  const refQuery = ref ? `&ref=${encodeURIComponent(ref)}` : '';
  const forceQuery = force ? '&force=1' : '';
  return apiGet(`/api/file?path=${encodeURIComponent(filePath)}${refQuery}${forceQuery}`);
}

/* ---------- Lazy Loader for @google/model-viewer (3D .glb/.gltf) ---------- */
let modelViewerPromise = null;
function ensureModelViewerLoaded() {
  if (window.customElements?.get('model-viewer')) {
    return Promise.resolve();
  }
  if (!modelViewerPromise) {
    modelViewerPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.type = 'module';
      script.src = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js';
      script.onload = () => resolve();
      script.onerror = () => {
        modelViewerPromise = null;
        reject(new Error('無法載入 3D 檢視器元件（model-viewer）'));
      };
      document.head.appendChild(script);
    });
  }
  return modelViewerPromise;
}

function getRepoModels() {
  return (state.tree?.tree || [])
    .filter((item) => item.type === 'blob' && /\.(glb|gltf)$/i.test(item.path))
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));
}

function getModelCategory(filePath) {
  const parts = filePath.split('/');
  if (parts.length >= 3) return parts[parts.length - 2];
  if (parts.length === 2) return parts[0];
  return 'Models';
}

function humanizeModelName(filePath) {
  const base = (filePath.split('/').pop() || filePath)
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/^(sm|sk|bp|chr|prop|env|wpn)[_-]/i, '');
  return base
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/* ---------- Routing (Hash-based for universal static + serverless compatibility) ---------- */
function parseHashRoute() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw || raw === '/') {
    return { kind: 'doc', path: getDefaultDocPath() };
  }
  if (raw === '/commits') {
    return { kind: 'commits', path: '' };
  }
  if (raw === '/models') {
    return { kind: 'models', path: '' };
  }
  if (raw.startsWith('/file/')) {
    const decoded = decodeURIComponent(raw.slice('/file/'.length));
    return { kind: 'file', path: decoded };
  }
  if (raw.startsWith('/doc/')) {
    const decoded = decodeURIComponent(raw.slice('/doc/'.length));
    return { kind: 'doc', path: decoded };
  }
  return { kind: 'doc', path: getDefaultDocPath() };
}

function getDefaultDocPath() {
  const docs = state.tree?.docs || [];
  const readme = docs.find((d) => d.path.toLowerCase() === 'readme.md');
  if (readme) return readme.path;
  if (docs.length > 0) return docs[0].path;
  const firstBlob = state.tree?.tree?.find((t) => t.type === 'blob');
  return firstBlob ? firstBlob.path : 'README.md';
}

function navigateTo(kind, filePath = '') {
  closeMobileSidebar();
  state.rawMarkdownMode = false;
  if (kind === 'commits') {
    window.location.hash = '#/commits';
  } else if (kind === 'models') {
    window.location.hash = '#/models';
  } else if (kind === 'file') {
    window.location.hash = `#/file/${encodeURIComponent(filePath)}`;
  } else {
    window.location.hash = `#/doc/${encodeURIComponent(filePath)}`;
  }
}

/* ---------- Sidebar Rendering ---------- */
function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.sidebar-tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  if (tab === 'commits') {
    el.navDocs.hidden = false;
    el.navModels.hidden = true;
    el.navFiles.hidden = true;
    navigateTo('commits');
  } else if (tab === 'models') {
    el.navDocs.hidden = true;
    el.navModels.hidden = false;
    el.navFiles.hidden = true;
    if (state.route.kind !== 'models' && !/\.(glb|gltf)$/i.test(state.route.path || '')) {
      navigateTo('models');
    }
  } else {
    el.navDocs.hidden = tab !== 'docs';
    el.navModels.hidden = true;
    el.navFiles.hidden = tab !== 'files';
  }
}

function syncSidebarTabToRoute(route) {
  if (route.kind === 'commits') {
    state.activeTab = 'commits';
  } else if (route.kind === 'models' || (route.kind === 'file' && /\.(glb|gltf)$/i.test(route.path || ''))) {
    state.activeTab = 'models';
  } else if (state.activeTab === 'commits' || state.activeTab === 'models') {
    state.activeTab = route.kind === 'doc' ? 'docs' : 'files';
  }
  document.querySelectorAll('.sidebar-tab').forEach((b) => {
    const active = b.dataset.tab === state.activeTab;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  el.navDocs.hidden = state.activeTab !== 'docs' && state.activeTab !== 'commits';
  el.navModels.hidden = state.activeTab !== 'models';
  el.navFiles.hidden = state.activeTab !== 'files';
}

function renderModelsNav() {
  const models = getRepoModels();
  const hasModels = models.length > 0;
  el.tabModelsBtn.hidden = !hasModels;
  el.sidebarTabs.classList.toggle('has-models', hasModels);
  el.modelsCount.textContent = formatCount(models.length);

  if (!hasModels) {
    el.navModels.innerHTML = '';
    return;
  }

  const groups = new Map();
  for (const m of models) {
    const cat = getModelCategory(m.path);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(m);
  }

  const galleryActive = state.route.kind === 'models';
  const headerBtn = `
    <button class="nav-item ${galleryActive ? 'is-active' : ''}" type="button" data-open-models-gallery>
      <span class="nav-item-icon">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
      </span>
      <span class="nav-item-text">所有 3D 模型總覽</span>
      <span class="nav-item-badge">${models.length}</span>
    </button>
  `;

  const sectionsHtml = Array.from(groups.entries())
    .map(
      ([cat, list]) => `
      <div class="nav-section-label">${escapeHtml(cat)} (${list.length})</div>
      ${list
        .map((m) => {
          const active = state.route.kind === 'file' && state.route.path === m.path;
          return `
            <button class="nav-item ${active ? 'is-active' : ''}" type="button" data-model-path="${escapeHtml(m.path)}" title="${escapeHtml(m.path)}">
              <span class="nav-item-icon">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/></svg>
              </span>
              <span class="nav-item-text">${escapeHtml(humanizeModelName(m.path))}</span>
              <span class="nav-item-badge">${formatBytes(m.size)}</span>
            </button>
          `;
        })
        .join('')}
    `
    )
    .join('');

  el.navModels.innerHTML = headerBtn + sectionsHtml;

  el.navModels.querySelector('[data-open-models-gallery]')?.addEventListener('click', () => {
    navigateTo('models');
  });
  el.navModels.querySelectorAll('[data-model-path]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo('file', btn.dataset.modelPath));
  });
}

function renderDocsNav() {
  const docs = state.tree?.docs || [];
  el.docsCount.textContent = formatCount(docs.length);

  if (docs.length === 0) {
    el.navDocs.innerHTML = `<div class="search-empty">此儲存庫目前沒有 Markdown 文件</div>`;
    return;
  }

  const rootDocs = docs.filter((d) => !d.path.includes('/'));
  const nestedDocs = docs.filter((d) => d.path.includes('/'));

  const renderGroup = (label, list) => {
    if (!list.length) return '';
    return `
      <div class="nav-section-label">${escapeHtml(label)}</div>
      ${list
        .map((doc) => {
          const active = state.route.kind !== 'commits' && state.route.path === doc.path;
          return `
            <button class="nav-item ${active ? 'is-active' : ''}" data-doc-path="${escapeHtml(doc.path)}" type="button" title="${escapeHtml(doc.path)}">
              <span class="nav-item-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>
              </span>
              <span class="nav-item-text">${escapeHtml(humanizeDocName(doc.path))}</span>
            </button>
          `;
        })
        .join('')}
    `;
  };

  el.navDocs.innerHTML =
    renderGroup('專案首頁', rootDocs) +
    renderGroup('企劃與技術文件', nestedDocs);

  el.navDocs.querySelectorAll('[data-doc-path]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo('doc', btn.dataset.docPath));
  });
}

function buildNestedTree(flatItems) {
  const root = { name: '', path: '', type: 'tree', children: new Map() };
  for (const item of flatItems) {
    const parts = item.path.split('/');
    let node = root;
    let acc = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      acc = acc ? `${acc}/${part}` : part;
      const isLast = i === parts.length - 1;
      if (!node.children.has(part)) {
        node.children.set(part, {
          name: part,
          path: acc,
          type: isLast ? item.type : 'tree',
          size: isLast ? item.size : 0,
          children: new Map(),
        });
      }
      node = node.children.get(part);
    }
  }
  return root;
}

function renderFileTreeNode(node, depth = 0) {
  const entries = Array.from(node.children.values()).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
    return a.name.localeCompare(b.name, 'en', { numeric: true });
  });

  return entries
    .map((entry) => {
      const indent = 10 + depth * 14;
      if (entry.type === 'tree') {
        const isOpen = state.expandedFolders.has(entry.path);
        return `
          <div class="tree-folder ${isOpen ? 'is-open' : ''}" data-folder-path="${escapeHtml(entry.path)}">
            <button class="nav-item tree-folder-row" style="padding-left:${indent}px" type="button" data-toggle-folder="${escapeHtml(entry.path)}">
              <span class="tree-chevron">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
              </span>
              <span class="nav-item-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
              </span>
              <span class="nav-item-text">${escapeHtml(entry.name)}</span>
            </button>
            <div class="tree-children">${renderFileTreeNode(entry, depth + 1)}</div>
          </div>
        `;
      }

      const active = state.route.kind !== 'commits' && state.route.path === entry.path;
      const isMd = /\.md$/i.test(entry.name);
      return `
        <button class="nav-item ${active ? 'is-active' : ''}" style="padding-left:${indent + 16}px" type="button" data-file-path="${escapeHtml(entry.path)}" title="${escapeHtml(entry.path)}">
          <span class="nav-item-icon">
            ${
              isMd
                ? '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>'
                : '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
            }
          </span>
          <span class="nav-item-text">${escapeHtml(entry.name)}</span>
          ${entry.size === 0 ? '<span class="nav-item-badge">0B</span>' : ''}
        </button>
      `;
    })
    .join('');
}

function renderFilesNav() {
  const items = state.tree?.tree || [];
  el.filesCount.textContent = formatCount(state.tree?.totalFiles ?? 0);
  const nested = buildNestedTree(items);
  el.navFiles.innerHTML = `<div class="nav-section-label">專案完整目錄</div>${renderFileTreeNode(nested, 0)}`;

  el.navFiles.querySelectorAll('[data-toggle-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const folderPath = btn.dataset.toggleFolder;
      const wrapper = btn.closest('.tree-folder');
      if (state.expandedFolders.has(folderPath)) {
        state.expandedFolders.delete(folderPath);
        wrapper.classList.remove('is-open');
      } else {
        state.expandedFolders.add(folderPath);
        wrapper.classList.add('is-open');
      }
    });
  });

  el.navFiles.querySelectorAll('[data-file-path]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fp = btn.dataset.filePath;
      navigateTo(/\.md$/i.test(fp) ? 'doc' : 'file', fp);
    });
  });
}

function updateBreadcrumbs() {
  const repoName = state.status?.repo?.name || 'repository';
  if (state.route.kind === 'commits') {
    el.breadcrumbs.innerHTML = `
      <button class="crumb-btn" type="button" data-crumb-home>${escapeHtml(repoName)}</button>
      <span class="crumb-sep">/</span>
      <span class="crumb-current">更新紀錄 (Commits)</span>
    `;
  } else if (state.route.kind === 'models') {
    el.breadcrumbs.innerHTML = `
      <button class="crumb-btn" type="button" data-crumb-home>${escapeHtml(repoName)}</button>
      <span class="crumb-sep">/</span>
      <span class="crumb-current">3D 模型檢視庫</span>
    `;
  } else {
    const parts = (state.route.path || '').split('/').filter(Boolean);
    const pieces = [`<button class="crumb-btn" type="button" data-crumb-home>${escapeHtml(repoName)}</button>`];
    let acc = '';
    parts.forEach((seg, idx) => {
      acc = acc ? `${acc}/${seg}` : seg;
      pieces.push('<span class="crumb-sep">/</span>');
      if (idx === parts.length - 1) {
        pieces.push(`<span class="crumb-current">${escapeHtml(seg)}</span>`);
      } else {
        pieces.push(`<button class="crumb-btn" type="button" data-crumb-folder="${escapeHtml(acc)}">${escapeHtml(seg)}</button>`);
      }
    });
    el.breadcrumbs.innerHTML = pieces.join('');
  }

  el.breadcrumbs.querySelector('[data-crumb-home]')?.addEventListener('click', () => {
    navigateTo('doc', getDefaultDocPath());
  });
  el.breadcrumbs.querySelectorAll('[data-crumb-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const folder = btn.dataset.crumbFolder;
      state.expandedFolders.add(folder);
      setActiveTab('files');
      renderFilesNav();
      openMobileSidebar();
    });
  });
}

/* ---------- Markdown Rendering (GFM + GitHub Alerts + Mermaid + Relative Links) ---------- */
function transformGitHubAlerts(container) {
  const alertMap = {
    NOTE: { cls: 'note', label: 'NOTE', icon: 'ℹ️' },
    TIP: { cls: 'tip', label: 'TIP', icon: '💡' },
    IMPORTANT: { cls: 'important', label: 'IMPORTANT', icon: '📌' },
    WARNING: { cls: 'warning', label: 'WARNING', icon: '⚠️' },
    CAUTION: { cls: 'caution', label: 'CAUTION', icon: '🚨' },
  };

  container.querySelectorAll('blockquote').forEach((bq) => {
    const firstP = bq.querySelector('p');
    if (!firstP) return;
    const match = firstP.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>|\n)?([\s\S]*)$/i);
    if (!match) return;

    const kind = match[1].toUpperCase();
    const restHtml = match[2].trim();
    const meta = alertMap[kind];

    const box = document.createElement('div');
    box.className = `markdown-alert markdown-alert-${meta.cls}`;

    const title = document.createElement('div');
    title.className = 'markdown-alert-title';
    title.textContent = `${meta.icon} ${meta.label}`;
    box.appendChild(title);

    if (restHtml) {
      firstP.innerHTML = restHtml;
    } else {
      firstP.remove();
    }

    while (bq.firstChild) {
      box.appendChild(bq.firstChild);
    }
    bq.replaceWith(box);
  });
}

function enhanceMarkdownDom(container, filePath) {
  // 1. Transform GitHub Alerts
  transformGitHubAlerts(container);

  // 2. Wrap tables in horizontal scroll wrapper
  container.querySelectorAll('table').forEach((tbl) => {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    tbl.parentNode.insertBefore(wrap, tbl);
    wrap.appendChild(tbl);
  });

  // 3. Inline HEX color swatch badges (e.g. `#38E8FF`)
  container.querySelectorAll('code').forEach((codeEl) => {
    if (codeEl.closest('pre')) return;
    const txt = codeEl.textContent.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(txt)) {
      const dot = document.createElement('span');
      dot.className = 'hex-swatch';
      dot.style.backgroundColor = txt;
      codeEl.prepend(dot);
    }
  });

  // 4. Intercept relative links & proxy relative images through /api/raw
  container.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (href.startsWith('#')) return;
    if (/^(https?:|mailto:|tel:)/i.test(href)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return;
    }
    const resolved = resolveRelativePath(filePath, href);
    const isMd = /\.md$/i.test(resolved);
    a.setAttribute('href', `#/${isMd ? 'doc' : 'file'}/${encodeURIComponent(resolved)}`);
    a.addEventListener('click', (e) => {
      e.preventDefault();
      // If link points to a directory like "./docs/", switch to file tree
      const isDir = state.tree?.tree?.some((t) => t.type === 'tree' && t.path === resolved.replace(/\/$/, ''));
      if (isDir) {
        const cleanDir = resolved.replace(/\/$/, '');
        state.expandedFolders.add(cleanDir);
        setActiveTab('files');
        renderFilesNav();
        openMobileSidebar();
        return;
      }
      navigateTo(isMd ? 'doc' : 'file', resolved);
    });
  });

  container.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (/^(https?:|data:|\/api\/|\.\/data\/)/i.test(src)) return;
    const resolved = resolveRelativePath(filePath, src);
    img.src = getRawFileUrl(resolved);
    img.loading = 'lazy';
  });

  // 5. Enhance fenced code blocks & Mermaid blocks
  const mermaidBlocks = [];
  container.querySelectorAll('pre > code').forEach((codeEl) => {
    const pre = codeEl.parentElement;
    const classNames = Array.from(codeEl.classList);
    const langClass = classNames.find((c) => c.startsWith('language-'));
    const lang = langClass ? langClass.replace('language-', '').toLowerCase() : '';
    const rawCode = codeEl.textContent || '';

    if (lang === 'mermaid') {
      const wrap = document.createElement('div');
      wrap.className = 'mermaid-wrap';

      const toolbar = document.createElement('div');
      toolbar.className = 'mermaid-toolbar';
      toolbar.innerHTML = `
        <span>Mermaid 圖表</span>
        <div class="mermaid-controls">
          <button class="mermaid-btn" type="button" data-zoom="out" title="縮小">－</button>
          <button class="mermaid-btn" type="button" data-zoom="reset" title="重設縮放">100%</button>
          <button class="mermaid-btn" type="button" data-zoom="in" title="放大">＋</button>
          <button class="mermaid-btn" type="button" data-zoom="expand" title="全螢幕檢視">展開</button>
        </div>
      `;

      const viewport = document.createElement('div');
      viewport.className = 'mermaid-viewport';

      const stage = document.createElement('div');
      stage.className = 'mermaid-stage';

      const inner = document.createElement('div');
      inner.className = 'mermaid';
      inner.textContent = rawCode;
      inner.dataset.mermaidSource = rawCode;

      stage.appendChild(inner);
      viewport.appendChild(stage);
      wrap.appendChild(toolbar);
      wrap.appendChild(viewport);
      pre.replaceWith(wrap);

      let zoom = 1;
      const resetBtn = toolbar.querySelector('[data-zoom="reset"]');
      const expandBtn = toolbar.querySelector('[data-zoom="expand"]');
      const applyZoom = () => {
        stage.style.transform = zoom === 1 ? '' : `scale(${zoom})`;
        resetBtn.textContent = `${Math.round(zoom * 100)}%`;
      };
      toolbar.querySelector('[data-zoom="in"]').addEventListener('click', () => {
        zoom = Math.min(2.4, +(zoom + 0.2).toFixed(2));
        applyZoom();
      });
      toolbar.querySelector('[data-zoom="out"]').addEventListener('click', () => {
        zoom = Math.max(0.5, +(zoom - 0.2).toFixed(2));
        applyZoom();
      });
      resetBtn.addEventListener('click', () => {
        zoom = 1;
        applyZoom();
      });
      expandBtn.addEventListener('click', () => {
        const fs = wrap.classList.toggle('is-fullscreen');
        expandBtn.textContent = fs ? '關閉全螢幕' : '展開';
      });

      mermaidBlocks.push(inner);
      return;
    }

    // Syntax highlight via highlight.js
    if (window.hljs) {
      const mapped = lang === 'gdscript' || lang === 'gd' ? 'python' : lang;
      if (mapped && window.hljs.getLanguage(mapped)) {
        codeEl.innerHTML = window.hljs.highlight(rawCode, { language: mapped }).value;
      } else {
        codeEl.innerHTML = window.hljs.highlightAuto(rawCode).value;
      }
    }

    const wrap = document.createElement('div');
    wrap.className = 'code-block-wrap';
    const header = document.createElement('div');
    header.className = 'code-block-header';
    header.innerHTML = `<span>${escapeHtml(lang || 'code')}</span>`;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-code-btn';
    copyBtn.textContent = '複製';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(rawCode);
        copyBtn.textContent = '已複製';
        setTimeout(() => { copyBtn.textContent = '複製'; }, 1600);
      } catch {
        showToast('無法寫入剪貼簿');
      }
    });
    header.appendChild(copyBtn);

    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(header);
    wrap.appendChild(pre);
  });

  // 6. Render Mermaid diagrams asynchronously
  if (mermaidBlocks.length > 0 && window.mermaid) {
    renderMermaidBlocks(mermaidBlocks);
  }

  // 7. Extract H1 title for sidebar label polish
  const h1 = container.querySelector('h1');
  if (h1 && h1.textContent.trim()) {
    const cleanTitle = h1.textContent.trim().replace(/^#+\s*/, '');
    if (filePath.toLowerCase() !== 'readme.md') {
      state.docTitleCache.set(filePath, cleanTitle);
      renderDocsNav();
    }
  }

  // 8. Build Right Sticky Table of Contents
  buildTableOfContents(container);
}

function sanitizeMermaidSource(src) {
  // Prevent Mermaid v11's markdown-in-labels parser from treating "1. ", "2. ", "- "
  // inside node/edge labels as Markdown lists ("Unsupported markdown: list").
  // Inserting a zero-width space (\u200B) keeps visual text identical without breaking Markdown.
  return String(src || '')
    .replace(/(["|]\s*)(\d+)\.(\s+)/g, '$1$2\u200B.$3')
    .replace(/(<br\s*\/?>\s*)(\d+)\.(\s+)/gi, '$1$2\u200B.$3')
    .replace(/(["|]\s*)([-*+])(\s+)/g, '$1$2\u200B$3')
    .replace(/(<br\s*\/?>\s*)([-*+])(\s+)/gi, '$1$2\u200B$3');
}

async function renderMermaidBlocks(blocks) {
  if (!window.mermaid || !blocks.length) return;
  try {
    const isDark = getTheme() === 'dark';
    window.mermaid.initialize({
      startOnLoad: false,
      theme: isDark ? 'dark' : 'neutral',
      securityLevel: 'loose',
      fontFamily: 'Inter, Noto Sans TC, sans-serif',
      flowchart: {
        htmlLabels: true,
        useMaxWidth: false,
        padding: 18,
        nodeSpacing: 44,
        rankSpacing: 52,
        wrappingWidth: 320,
      },
      themeVariables: isDark
        ? {
            fontSize: '14px',
            primaryColor: '#1f2631',
            primaryTextColor: '#e6edf3',
            primaryBorderColor: '#4a5568',
            lineColor: '#8b949e',
            edgeLabelBackground: '#161b22',
          }
        : {
            fontSize: '14px',
            primaryColor: '#ffffff',
            primaryTextColor: '#1f2328',
            primaryBorderColor: '#c9d1d9',
            lineColor: '#59636e',
            edgeLabelBackground: '#f7f8fa',
          },
    });
    for (let i = 0; i < blocks.length; i++) {
      const node = blocks[i];
      const rawSrc = node.dataset.mermaidSource || node.textContent;
      const safeSrc = sanitizeMermaidSource(rawSrc);
      const id = `mermaid-${Date.now()}-${i}`;
      try {
        const { svg } = await window.mermaid.render(id, safeSrc);
        node.innerHTML = svg;
        // Ensure foreignObject containers have breathing room for CJK font metrics
        const svgEl = node.querySelector('svg');
        if (svgEl) {
          svgEl.style.maxWidth = 'none';
          svgEl.querySelectorAll('foreignObject').forEach((fo) => {
            const w = Number.parseFloat(fo.getAttribute('width') || '0');
            if (w > 0) fo.setAttribute('width', String(Math.ceil(w + 18)));
          });
        }
      } catch {
        node.innerHTML = `<pre style="text-align:left;font-size:12px;margin:0">${escapeHtml(rawSrc)}</pre>`;
      }
    }
  } catch { /* ignore */ }
}

function buildTableOfContents(container) {
  if (state.tocObserver) {
    state.tocObserver.disconnect();
    state.tocObserver = null;
  }

  const headings = Array.from(container.querySelectorAll('h2, h3'));
  if (headings.length < 2) {
    el.tocRail.hidden = true;
    el.tocList.innerHTML = '';
    return;
  }

  const slugCounts = new Map();
  const items = headings.map((h) => {
    const text = h.textContent.trim();
    const baseSlug = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
    const count = slugCounts.get(baseSlug) || 0;
    slugCounts.set(baseSlug, count + 1);
    const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
    h.id = id;
    return { id, text, level: h.tagName === 'H3' ? 3 : 2, node: h };
  });

  el.tocList.innerHTML = items
    .map(
      (item) =>
        `<a class="toc-link level-${item.level}" href="#${escapeHtml(item.id)}" data-toc-id="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>`
    )
    .join('');

  el.tocList.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(a.dataset.tocId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  el.tocRail.hidden = false;

  // Scroll-spy active heading
  state.tocObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((e) => e.isIntersecting);
      if (!visible.length) return;
      const topEntry = visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      const activeId = topEntry.target.id;
      el.tocList.querySelectorAll('.toc-link').forEach((link) => {
        link.classList.toggle('is-active', link.dataset.tocId === activeId);
      });
    },
    { rootMargin: '-64px 0px -72% 0px', threshold: 0.1 }
  );

  items.forEach((item) => state.tocObserver.observe(item.node));
}

/* ---------- Views ---------- */
function renderLoadingSkeleton() {
  el.tocRail.hidden = true;
  el.contentArea.innerHTML = `
    <div class="loading-state">
      <div class="skeleton skeleton-title"></div>
      <div class="skeleton skeleton-line"></div>
      <div class="skeleton skeleton-line short"></div>
      <div class="skeleton skeleton-block"></div>
    </div>
  `;
}

function renderDocumentView(file) {
  const docs = state.tree?.docs || [];
  const docIdx = docs.findIndex((d) => d.path === file.path);
  const prevDoc = docIdx > 0 ? docs[docIdx - 1] : null;
  const nextDoc = docIdx >= 0 && docIdx < docs.length - 1 ? docs[docIdx + 1] : null;

  // Count GFM checklist items for subtle progress card (e.g. README milestone tracker)
  const checkedMatches = (file.content || '').match(/^\s*[-*]\s+\[[xX]\]\s+/gm) || [];
  const uncheckedMatches = (file.content || '').match(/^\s*[-*]\s+\[\s\]\s+/gm) || [];
  const totalTasks = checkedMatches.length + uncheckedMatches.length;
  const pct = totalTasks > 0 ? Math.round((checkedMatches.length / totalTasks) * 100) : 0;

  const progressHtml =
    totalTasks >= 3
      ? `
        <div class="progress-card">
          <div class="progress-info">
            <div class="progress-title">文件檢核清單進度</div>
            <div class="progress-sub">已完成 ${checkedMatches.length} / ${totalTasks} 項里程碑（與 GitHub 即時同步）</div>
          </div>
          <div class="progress-track-wrap">
            <div class="progress-pct">${pct}%</div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
      `
      : '';

  const downloadUrl = getRawFileUrl(file.path, { download: true });

  const pagerHtml =
    prevDoc || nextDoc
      ? `
        <div class="doc-pager">
          ${
            prevDoc
              ? `<a class="pager-card" href="#/doc/${encodeURIComponent(prevDoc.path)}">
                   <span class="pager-label">← 上一篇</span>
                   <span class="pager-title">${escapeHtml(humanizeDocName(prevDoc.path))}</span>
                 </a>`
              : '<div></div>'
          }
          ${
            nextDoc
              ? `<a class="pager-card is-next" href="#/doc/${encodeURIComponent(nextDoc.path)}">
                   <span class="pager-label">下一篇 →</span>
                   <span class="pager-title">${escapeHtml(humanizeDocName(nextDoc.path))}</span>
                 </a>`
              : ''
          }
        </div>
      `
      : '';

  el.contentArea.innerHTML = `
    <div class="doc-container">
      <div class="doc-toolbar">
        <div class="doc-meta-pills">
          <span class="meta-pill">${escapeHtml(file.path)}</span>
          <span class="meta-pill">${file.lines} 行</span>
          <span class="meta-pill">${formatBytes(file.size)}</span>
        </div>
        <div class="doc-actions">
          <button class="action-btn" id="toggle-raw-md-btn" type="button">
            ${state.rawMarkdownMode ? '閱讀模式' : '原始碼'}
          </button>
          <button class="action-btn" id="copy-doc-link-btn" type="button">複製連結</button>
          <button class="action-btn" id="download-doc-btn" type="button">下載</button>
        </div>
      </div>
      ${state.rawMarkdownMode ? '' : progressHtml}
      <article id="markdown-root" class="${state.rawMarkdownMode ? '' : 'markdown-body'}"></article>
      ${pagerHtml}
    </div>
  `;

  document.getElementById('toggle-raw-md-btn')?.addEventListener('click', () => {
    state.rawMarkdownMode = !state.rawMarkdownMode;
    renderDocumentView(file);
  });

  document.getElementById('copy-doc-link-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('已複製本頁分享連結');
    } catch {
      showToast('複製失敗');
    }
  });

  document.getElementById('download-doc-btn')?.addEventListener('click', () => {
    downloadTextFile(file.name, file.content || '');
    showToast(`已下載 ${file.name}`);
  });

  const mdRoot = document.getElementById('markdown-root');
  if (state.rawMarkdownMode) {
    el.tocRail.hidden = true;
    renderCodeCardInto(mdRoot, file);
    return;
  }

  const rawHtml = window.marked
    ? window.marked.parse(file.content || '', { gfm: true, breaks: false })
    : `<pre>${escapeHtml(file.content || '')}</pre>`;
  const safeHtml = window.DOMPurify
    ? window.DOMPurify.sanitize(rawHtml, { ADD_ATTR: ['target', 'rel'] })
    : rawHtml;

  mdRoot.innerHTML = safeHtml;
  enhanceMarkdownDom(mdRoot, file.path);
}

function renderCodeCardInto(target, file) {
  const rawUrl = getRawFileUrl(file.path, { download: false });
  const downloadUrl = getRawFileUrl(file.path, { download: true });

  if (file.isImage) {
    target.innerHTML = `
      <div class="code-card">
        <div class="code-card-header">
          <div class="code-card-info">
            <span class="code-card-filename">${escapeHtml(file.name)}</span>
            <span>${formatBytes(file.size)}</span>
          </div>
          <div class="doc-actions">
            <a class="action-btn" href="${rawUrl}" target="_blank" rel="noopener">新分頁檢視</a>
            <a class="action-btn" href="${downloadUrl}" download="${escapeHtml(file.name)}">下載圖片</a>
          </div>
        </div>
        <div class="binary-preview">
          <img src="${rawUrl}" alt="${escapeHtml(file.name)}" />
        </div>
      </div>
    `;
    return;
  }

  const isModel = Boolean(file.isModel || /\.(glb|gltf)$/i.test(file.path || ''));
  if (isModel && !file.tooLarge) {
    renderModelViewerInto(target, file, rawUrl, downloadUrl);
    return;
  }

  if (file.isBinary || file.tooLarge || file.content === null) {
    target.innerHTML = `
      <div class="code-card">
        <div class="code-card-header">
          <div class="code-card-info">
            <span class="code-card-filename">${escapeHtml(file.name)}</span>
            <span>${formatBytes(file.size)}</span>
          </div>
          <div class="doc-actions">
            <a class="action-btn" href="${downloadUrl}" download="${escapeHtml(file.name)}">下載檔案</a>
          </div>
        </div>
        <div class="binary-preview">
          <p>${file.tooLarge ? '此檔案容量較大，不支援網頁預覽。' : '此檔案為二進位資源檔（例如 3D 模型、音訊或壓縮檔）。'}</p>
          <a class="btn-sm-primary" href="${downloadUrl}" download="${escapeHtml(file.name)}" style="display:inline-block;padding:8px 16px;text-decoration:none">下載 ${escapeHtml(file.name)}</a>
        </div>
      </div>
    `;
    return;
  }

  const lines = file.content.split(/\r?\n/);
  const lang = getFileLanguage(file.path);
  let highlightedLines;
  if (window.hljs && file.content.length < 300_000) {
    try {
      const html =
        lang && window.hljs.getLanguage(lang)
          ? window.hljs.highlight(file.content, { language: lang }).value
          : window.hljs.highlightAuto(file.content).value;
      highlightedLines = html.split(/\r?\n/);
    } catch {
      highlightedLines = lines.map(escapeHtml);
    }
  } else {
    highlightedLines = lines.map(escapeHtml);
  }

  const rowsHtml = lines
    .map(
      (_, i) =>
        `<tr><td class="code-line-num">${i + 1}</td><td class="code-line-text">${highlightedLines[i] ?? ''}</td></tr>`
    )
    .join('');

  target.innerHTML = `
    <div class="code-card">
      <div class="code-card-header">
        <div class="code-card-info">
          <span class="code-card-filename">${escapeHtml(file.name)}</span>
          <span class="meta-pill">${lines.length} 行</span>
          <span class="meta-pill">${formatBytes(file.size)}</span>
        </div>
        <div class="doc-actions">
          <button class="action-btn" id="copy-raw-code-btn" type="button">複製程式碼</button>
          <button class="action-btn" id="download-raw-code-btn" type="button">下載</button>
        </div>
      </div>
      <div class="code-scroll">
        <table class="code-table"><tbody>${rowsHtml}</tbody></table>
      </div>
    </div>
  `;

  document.getElementById('copy-raw-code-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(file.content);
      showToast('已複製檔案內容');
    } catch {
      showToast('複製失敗');
    }
  });

  document.getElementById('download-raw-code-btn')?.addEventListener('click', () => {
    downloadTextFile(file.name, file.content);
    showToast(`已下載 ${file.name}`);
  });
}

function renderModelViewerInto(target, file, rawUrl, downloadUrl) {
  const models = getRepoModels();
  const idx = models.findIndex((m) => m.path === file.path);
  const prevModel = idx > 0 ? models[idx - 1] : null;
  const nextModel = idx >= 0 && idx < models.length - 1 ? models[idx + 1] : null;
  const category = getModelCategory(file.path);

  const pagerHtml =
    prevModel || nextModel
      ? `
        <div class="doc-pager" style="margin-top:24px;padding-top:20px">
          ${
            prevModel
              ? `<a class="pager-card" href="#/file/${encodeURIComponent(prevModel.path)}">
                   <span class="pager-label">← 上一個 3D 模型</span>
                   <span class="pager-title">${escapeHtml(humanizeModelName(prevModel.path))}</span>
                 </a>`
              : '<div></div>'
          }
          ${
            nextModel
              ? `<a class="pager-card is-next" href="#/file/${encodeURIComponent(nextModel.path)}">
                   <span class="pager-label">下一個 3D 模型 →</span>
                   <span class="pager-title">${escapeHtml(humanizeModelName(nextModel.path))}</span>
                 </a>`
              : ''
          }
        </div>
      `
      : '';

  target.innerHTML = `
    <div class="model-viewer-card" id="model-viewer-card">
      <div class="code-card-header">
        <div class="code-card-info">
          <span class="code-card-filename">${escapeHtml(humanizeModelName(file.path))}</span>
          <span class="meta-pill">${escapeHtml(category)}</span>
          <span class="meta-pill">${escapeHtml(file.name)}</span>
          <span class="meta-pill">${formatBytes(file.size)}</span>
        </div>
        <div class="doc-actions">
          <button class="action-btn" id="open-models-list-btn" type="button">3D 總覽</button>
          <button class="action-btn" id="copy-model-link-btn" type="button">複製連結</button>
          <a class="action-btn" href="${downloadUrl}" download="${escapeHtml(file.name)}">下載 .glb</a>
        </div>
      </div>

      <div class="model-stage-wrap" id="model-stage-wrap" data-backdrop="dark">
        <div class="model-loading-overlay" id="model-loading-overlay">
          <span id="model-loading-text">正在載入 3D 模型…</span>
          <div class="model-progress-track">
            <div class="model-progress-fill" id="model-progress-fill"></div>
          </div>
        </div>
        <model-viewer
          id="interactive-model-viewer"
          src="${escapeHtml(rawUrl)}"
          alt="${escapeHtml(file.name)}"
          camera-controls
          auto-rotate
          auto-rotate-delay="0"
          rotation-per-second="18deg"
          shadow-intensity="1"
          shadow-softness="0.8"
          exposure="1.05"
          tone-mapping="neutral"
          interaction-prompt="none"
          touch-action="pan-y"
        ></model-viewer>
      </div>

      <div class="model-controls-bar">
        <div class="model-controls-group">
          <button class="model-ctrl-btn is-active" id="mv-rotate-btn" type="button">自動旋轉</button>
          <button class="model-ctrl-btn" id="mv-light-btn" type="button">燈光：標準</button>
          <button class="model-ctrl-btn" id="mv-bg-btn" type="button">背景：深色</button>
          <button class="model-ctrl-btn" id="mv-reset-btn" type="button">重設視角</button>
          <button class="model-ctrl-btn" id="mv-fullscreen-btn" type="button">全螢幕</button>
        </div>
        <span class="model-hint">左鍵拖曳旋轉 · 滾輪縮放 · 右鍵平移</span>
      </div>
    </div>
    ${pagerHtml}
  `;

  document.getElementById('open-models-list-btn')?.addEventListener('click', () => navigateTo('models'));
  document.getElementById('copy-model-link-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('已複製 3D 模型分享連結');
    } catch {
      showToast('複製失敗');
    }
  });

  const card = document.getElementById('model-viewer-card');
  const stage = document.getElementById('model-stage-wrap');
  const overlay = document.getElementById('model-loading-overlay');
  const loadingText = document.getElementById('model-loading-text');
  const progressFill = document.getElementById('model-progress-fill');
  const mv = document.getElementById('interactive-model-viewer');

  ensureModelViewerLoaded()
    .then(() => {
      if (!mv) return;
      mv.addEventListener('progress', (ev) => {
        const pct = Math.round((ev.detail?.totalProgress || 0) * 100);
        if (progressFill) progressFill.style.width = `${pct}%`;
        if (loadingText) loadingText.textContent = pct >= 100 ? '正在建構 3D 場景…' : `載入 3D 模型中 ${pct}%`;
      });
      mv.addEventListener('load', () => {
        if (progressFill) progressFill.style.width = '100%';
        overlay?.classList.add('is-done');
        setTimeout(() => { if (overlay) overlay.hidden = true; }, 260);
      });
      mv.addEventListener('error', () => {
        if (loadingText) loadingText.textContent = '3D 模型載入失敗，請改用右上角下載檢視。';
      });
    })
    .catch((err) => {
      if (loadingText) loadingText.textContent = err.message || '無法載入 3D 檢視器元件';
    });

  // Auto-rotate toggle
  const rotateBtn = document.getElementById('mv-rotate-btn');
  rotateBtn?.addEventListener('click', () => {
    const enabled = mv.hasAttribute('auto-rotate');
    if (enabled) mv.removeAttribute('auto-rotate');
    else mv.setAttribute('auto-rotate', '');
    rotateBtn.classList.toggle('is-active', !enabled);
  });

  // Lighting preset cycler
  const lightPresets = [
    { label: '燈光：標準', exposure: '1.05', shadow: '1' },
    { label: '燈光：明亮', exposure: '1.45', shadow: '0.6' },
    { label: '燈光：戲劇', exposure: '0.82', shadow: '1.6' },
  ];
  let lightIdx = 0;
  const lightBtn = document.getElementById('mv-light-btn');
  lightBtn?.addEventListener('click', () => {
    lightIdx = (lightIdx + 1) % lightPresets.length;
    const p = lightPresets[lightIdx];
    mv.setAttribute('exposure', p.exposure);
    mv.setAttribute('shadow-intensity', p.shadow);
    lightBtn.textContent = p.label;
  });

  // Backdrop cycler
  const backdrops = [
    { key: 'dark', label: '背景：深色' },
    { key: 'light', label: '背景：淺色' },
    { key: 'grid', label: '背景：網格' },
  ];
  let bgIdx = 0;
  const bgBtn = document.getElementById('mv-bg-btn');
  bgBtn?.addEventListener('click', () => {
    bgIdx = (bgIdx + 1) % backdrops.length;
    const b = backdrops[bgIdx];
    stage.dataset.backdrop = b.key;
    bgBtn.textContent = b.label;
  });

  // Reset camera
  document.getElementById('mv-reset-btn')?.addEventListener('click', () => {
    mv.cameraOrbit = 'auto auto auto';
    mv.cameraTarget = 'auto auto auto';
    mv.fieldOfView = 'auto';
    if (typeof mv.jumpCameraToGoal === 'function') mv.jumpCameraToGoal();
  });

  // Fullscreen toggle
  const fsBtn = document.getElementById('mv-fullscreen-btn');
  fsBtn?.addEventListener('click', () => {
    const fs = card.classList.toggle('is-fullscreen');
    fsBtn.textContent = fs ? '關閉全螢幕' : '全螢幕';
    fsBtn.classList.toggle('is-active', fs);
  });
}

function renderModelsGalleryView(selectedCategory = 'ALL') {
  el.tocRail.hidden = true;
  const models = getRepoModels();
  const categories = new Map();
  for (const m of models) {
    const cat = getModelCategory(m.path);
    categories.set(cat, (categories.get(cat) || 0) + 1);
  }

  const filtered =
    selectedCategory === 'ALL'
      ? models
      : models.filter((m) => getModelCategory(m.path) === selectedCategory);

  const pillsHtml = [
    `<button class="filter-pill ${selectedCategory === 'ALL' ? 'is-active' : ''}" type="button" data-cat="ALL">全部 (${models.length})</button>`,
    ...Array.from(categories.entries()).map(
      ([cat, count]) =>
        `<button class="filter-pill ${selectedCategory === cat ? 'is-active' : ''}" type="button" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} (${count})</button>`
    ),
  ].join('');

  const cardsHtml = filtered
    .map(
      (m) => `
      <button class="model-grid-card" type="button" data-open-model="${escapeHtml(m.path)}">
        <div>
          <div class="model-card-top">
            <span class="model-cube-badge" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" y1="22" x2="12" y2="12"/></svg>
            </span>
            <span class="model-card-cat">${escapeHtml(getModelCategory(m.path))}</span>
          </div>
          <div class="model-card-title" style="margin-top:10px">${escapeHtml(humanizeModelName(m.path))}</div>
          <div class="model-card-file" title="${escapeHtml(m.path)}">${escapeHtml(m.path.split('/').pop())}</div>
        </div>
        <div class="model-card-foot">
          <span>${formatBytes(m.size)}</span>
          <span class="model-card-cta">360° 預覽 →</span>
        </div>
      </button>
    `
    )
    .join('');

  el.contentArea.innerHTML = `
    <div class="models-container">
      <div class="page-header">
        <h1>互動 3D 模型檢視庫</h1>
        <p>共同步 <strong>${models.length}</strong> 個 PBR 3D 資產（<code>.glb</code>），點擊任一張卡片即可在瀏覽器內直接 360° 旋轉、縮放、切換燈光與展台背景。</p>
      </div>
      <div class="models-filter-bar">${pillsHtml}</div>
      <div class="models-grid">${cardsHtml || '<div class="search-empty">此分類暫無模型</div>'}</div>
    </div>
  `;

  el.contentArea.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => renderModelsGalleryView(btn.dataset.cat));
  });
  el.contentArea.querySelectorAll('[data-open-model]').forEach((btn) => {
    btn.addEventListener('click', () => navigateTo('file', btn.dataset.openModel));
  });
}

function renderCodeFileView(file) {
  el.tocRail.hidden = true;
  el.contentArea.innerHTML = `<div class="code-container" id="code-view-root"></div>`;
  renderCodeCardInto(document.getElementById('code-view-root'), file);
}

function renderCommitsView(commitsData) {
  el.tocRail.hidden = true;
  const commits = commitsData.commits || [];

  // Group by date string
  const groups = new Map();
  for (const c of commits) {
    const dayKey = c.date
      ? new Date(c.date).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })
      : '未知日期';
    if (!groups.has(dayKey)) groups.set(dayKey, []);
    groups.get(dayKey).push(c);
  }

  const groupsHtml = Array.from(groups.entries())
    .map(
      ([day, list]) => `
      <section class="commit-group">
        <div class="commit-date-heading">${escapeHtml(day)}</div>
        <div class="commit-list">
          ${list
            .map(
              (c) => `
            <div class="commit-row">
              <div class="commit-main">
                <div class="commit-headline">${escapeHtml(c.headline)}</div>
                ${c.body ? `<pre class="commit-body">${escapeHtml(c.body)}</pre>` : ''}
                <div class="commit-meta">
                  ${c.authorAvatar ? `<img class="commit-avatar" src="${escapeHtml(c.authorAvatar)}" alt="" loading="lazy" />` : ''}
                  <span>${escapeHtml(c.authorName)}</span>
                  <span>·</span>
                  <span title="${escapeHtml(formatDateTime(c.date))}">${escapeHtml(formatRelativeTime(c.date))}</span>
                </div>
              </div>
              <span class="commit-sha" title="${escapeHtml(c.sha)}">${escapeHtml(c.shortSha)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `
    )
    .join('');

  el.contentArea.innerHTML = `
    <div class="commits-container">
      <div class="page-header">
        <h1>更新紀錄 (Commits)</h1>
        <p>與 GitHub 儲存庫 <code>${escapeHtml(state.status?.repo?.fullName || '')}</code> 的 <code>${escapeHtml(state.status?.repo?.defaultBranch || 'main')}</code> 分支即時同步。</p>
      </div>
      ${groupsHtml || '<div class="search-empty">目前沒有提交紀錄</div>'}
    </div>
  `;
}

function renderSetupOrError(err) {
  el.tocRail.hidden = true;
  el.sidebarSyncDot.className = 'sync-dot is-error';
  el.liveStatusPill.querySelector('.status-dot').className = 'status-dot is-error';

  if (err.code === 'TOKEN_REQUIRED' || err.code === 'INVALID_TOKEN' || err.code === 'FORBIDDEN') {
    const repoSlug = err.details ? `${err.details.owner}/${err.details.repo}` : 'ZHAZHA1129/yggdrasil-severed-protocol';
    el.liveStatusText.textContent = '需要設定 Token';
    el.sidebarCommitSha.textContent = '等待授權設定';
    el.repoTitle.textContent = err.details?.repo || 'yggdrasil-severed-protocol';
    el.contentArea.innerHTML = `
      <div class="setup-card">
        <div class="setup-badge">私人儲存庫連線設定</div>
        <h1>尚待設定唯讀 GitHub Token</h1>
        <p>${escapeHtml(err.message)}</p>
        <p>由於目標儲存庫 <code>${escapeHtml(repoSlug)}</code> 目前為 <strong>Private（私人專案）</strong>，伺服器需要一組「僅限唯讀」的 GitHub Token 才能安全地代理讀取並同步顯示給訪客（Token 僅存於伺服器端，不會暴露於瀏覽器）。</p>
        <ol class="setup-steps">
          <li>前往 GitHub <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong> 建立新 Token。</li>
          <li><strong>Repository access</strong> 選擇 <em>Only select repositories</em> 並只勾選 <code>${escapeHtml(repoSlug)}</code>。</li>
          <li><strong>Permissions → Repository permissions</strong> 只開啟 <code>Contents: Read-only</code>（Metadata 會自動勾選 Read-only）。</li>
          <li><strong>本機測試</strong>：複製專案目錄下的 <code>.env.example</code> 為 <code>.env</code>，填入：
            <code class="setup-code">GITHUB_TOKEN=github_pat_你的唯讀Token</code>
            存檔後重新啟動 <code>npm start</code> 即可！
          </li>
          <li><strong>部署上線（Vercel）</strong>：在 Vercel 專案的 <strong>Settings → Environment Variables</strong> 新增 <code>GITHUB_TOKEN</code> 後重新部署，即可把網址分享給他人即時觀看。</li>
        </ol>
        <button class="btn-sm-primary" id="retry-connect-btn" type="button" style="padding:8px 16px">重新檢查連線</button>
      </div>
    `;
    document.getElementById('retry-connect-btn')?.addEventListener('click', () => bootstrap(true));
    return;
  }

  el.liveStatusText.textContent = '連線異常';
  el.contentArea.innerHTML = `
    <div class="setup-card">
      <div class="setup-badge" style="background:var(--red-soft);color:var(--red)">讀取失敗</div>
      <h1>無法同步 GitHub 專案</h1>
      <p>${escapeHtml(err.message || '發生未知錯誤')}</p>
      <button class="btn-sm-primary" id="retry-connect-btn" type="button" style="padding:8px 16px">重試同步</button>
    </div>
  `;
  document.getElementById('retry-connect-btn')?.addEventListener('click', () => bootstrap(true));
}

/* ---------- Core Data Flow & Live Sync ---------- */
function updateSyncIndicators(syncing = false) {
  state.isSyncing = syncing;
  el.syncNowBtn.classList.toggle('is-spinning', syncing);
  const topDot = el.liveStatusPill.querySelector('.status-dot');

  if (syncing) {
    el.sidebarSyncDot.className = 'sync-dot is-syncing';
    topDot.className = 'status-dot is-syncing';
    el.liveStatusText.textContent = '同步中…';
    return;
  }

  if (!state.status) return;
  const { repo, latestCommit, checkedAt } = state.status;
  el.sidebarSyncDot.className = 'sync-dot';
  topDot.className = 'status-dot';

  el.repoTitle.textContent = state.status.siteTitle || repo.name;
  el.repoBranch.textContent = repo.defaultBranch || 'main';
  el.repoVisibility.hidden = false;
  el.repoVisibility.textContent = repo.isPrivate ? 'Private · Live' : 'Public · Live';

  el.sidebarCommitSha.textContent = `${latestCommit.shortSha} · ${latestCommit.headline}`;
  el.sidebarCommitSha.title = `${latestCommit.sha}\n${latestCommit.message}`;
  el.sidebarSyncTime.textContent = `更新於 ${formatRelativeTime(latestCommit.date)}（檢查於 ${formatRelativeTime(checkedAt)}）`;
  el.liveStatusText.textContent = `已同步 · ${latestCommit.shortSha}`;

  document.title = `${state.status.siteTitle || repo.name}`;
}

async function renderCurrentRoute({ force = false } = {}) {
  state.route = parseHashRoute();
  syncSidebarTabToRoute(state.route);
  updateBreadcrumbs();
  renderDocsNav();
  renderModelsNav();
  renderFilesNav();
  renderLoadingSkeleton();

  try {
    if (state.route.kind === 'commits') {
      const commitsData = await fetchCommits(state.currentSha, force);
      renderCommitsView(commitsData);
      return;
    }

    if (state.route.kind === 'models') {
      renderModelsGalleryView('ALL');
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    const file = await fetchFile(state.route.path, state.currentSha, force);
    if (file.isMarkdown && state.route.kind === 'doc') {
      renderDocumentView(file);
    } else if (file.isMarkdown && !state.rawMarkdownMode) {
      renderDocumentView(file);
    } else {
      renderCodeFileView(file);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    renderSetupOrError(err);
  }
}

async function bootstrap(force = false) {
  updateSyncIndicators(true);
  try {
    const status = await fetchStatus(force);
    state.status = status;
    state.currentSha = status.latestCommit.sha;

    const tree = await fetchTree(state.currentSha, force);
    state.tree = tree;

    updateSyncIndicators(false);
    await renderCurrentRoute({ force });
    startAutoSyncPolling();
  } catch (err) {
    updateSyncIndicators(false);
    renderSetupOrError(err);
  }
}

async function checkForUpdates({ manual = false } = {}) {
  if (state.isSyncing) return;
  if (manual) updateSyncIndicators(true);

  try {
    const latest = await fetchStatus(manual);
    const previousSha = state.currentSha;
    state.status = latest;

    if (previousSha && latest.latestCommit.sha !== previousSha) {
      // New commit detected! Refresh tree + current view seamlessly
      state.currentSha = latest.latestCommit.sha;
      state.docTitleCache.clear();
      state.tree = await fetchTree(state.currentSha, true);
      el.updateBanner.hidden = true;
      updateSyncIndicators(false);
      await renderCurrentRoute({ force: true });
      showToast(`已自動同步最新提交：${latest.latestCommit.shortSha} ${latest.latestCommit.headline}`);
    } else {
      updateSyncIndicators(false);
      if (manual) showToast(`已是最新版本（${latest.latestCommit.shortSha}）`);
    }
  } catch (err) {
    updateSyncIndicators(false);
    if (manual) showToast(err.message || '同步檢查失敗');
  }
}

function startAutoSyncPolling() {
  clearInterval(state.syncTimer);
  state.syncTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      checkForUpdates({ manual: false });
    }
  }, POLL_INTERVAL_MS);
}

/* ---------- Quick Search Modal (Ctrl+K) ---------- */
function getSearchCandidates() {
  const query = state.searchQuery.trim().toLowerCase();
  const blobs = (state.tree?.tree || []).filter((item) => item.type === 'blob');

  const scored = blobs
    .map((item) => {
      const displayName = /\.md$/i.test(item.path) ? humanizeDocName(item.path) : item.path.split('/').pop();
      const hay = `${displayName} ${item.path}`.toLowerCase();
      if (!query) {
        return { item, displayName, score: /\.md$/i.test(item.path) ? 2 : 1 };
      }
      const idx = hay.indexOf(query);
      if (idx === -1) return null;
      return { item, displayName, score: (idx === 0 ? 10 : 5) + (/\.md$/i.test(item.path) ? 2 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.item.path.localeCompare(b.item.path))
    .slice(0, 30);

  return scored;
}

function renderSearchResults() {
  const list = getSearchCandidates();
  if (state.searchIndex >= list.length) state.searchIndex = 0;

  if (!list.length) {
    el.searchResults.innerHTML = `<div class="search-empty">找不到符合「${escapeHtml(state.searchQuery)}」的文件或檔案</div>`;
    return;
  }

  el.searchResults.innerHTML = list
    .map(
      ({ item, displayName }, idx) => `
      <button class="search-result-item ${idx === state.searchIndex ? 'is-selected' : ''}" type="button" data-search-idx="${idx}" data-search-path="${escapeHtml(item.path)}">
        <span class="nav-item-icon">
          ${
            /\.md$/i.test(item.path)
              ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>'
              : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
          }
        </span>
        <div>
          <div class="search-result-name">${escapeHtml(displayName)}</div>
          <div class="search-result-path">${escapeHtml(item.path)}</div>
        </div>
      </button>
    `
    )
    .join('');

  el.searchResults.querySelectorAll('[data-search-path]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetPath = btn.dataset.searchPath;
      closeSearchModal();
      navigateTo(/\.md$/i.test(targetPath) ? 'doc' : 'file', targetPath);
    });
  });
}

function openSearchModal() {
  state.searchOpen = true;
  state.searchQuery = '';
  state.searchIndex = 0;
  el.searchInput.value = '';
  el.searchModal.hidden = false;
  renderSearchResults();
  setTimeout(() => el.searchInput.focus(), 10);
}

function closeSearchModal() {
  state.searchOpen = false;
  el.searchModal.hidden = true;
}

/* ---------- Mobile Sidebar Helpers ---------- */
function openMobileSidebar() {
  el.sidebar.classList.add('is-open');
  el.backdrop.classList.add('is-visible');
}

function closeMobileSidebar() {
  el.sidebar.classList.remove('is-open');
  el.backdrop.classList.remove('is-visible');
}

/* ---------- Event Listeners ---------- */
function bindEvents() {
  document.querySelectorAll('.sidebar-tab').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  document.getElementById('sidebar-open-btn')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebar-close-btn')?.addEventListener('click', closeMobileSidebar);
  el.backdrop.addEventListener('click', closeMobileSidebar);

  el.syncNowBtn.addEventListener('click', () => checkForUpdates({ manual: true }));
  el.liveStatusPill.addEventListener('click', () => checkForUpdates({ manual: true }));
  el.updateBannerBtn.addEventListener('click', () => checkForUpdates({ manual: true }));

  el.themeToggleBtn.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    // Re-render any Mermaid diagrams on current page to match new theme
    const mermaidNodes = Array.from(document.querySelectorAll('.mermaid[data-mermaid-source]'));
    if (mermaidNodes.length) renderMermaidBlocks(mermaidNodes);
  });

  document.getElementById('open-search-btn')?.addEventListener('click', openSearchModal);
  el.searchModal.addEventListener('click', (e) => {
    if (e.target === el.searchModal) closeSearchModal();
  });

  el.searchInput.addEventListener('input', () => {
    state.searchQuery = el.searchInput.value;
    state.searchIndex = 0;
    renderSearchResults();
  });

  el.searchInput.addEventListener('keydown', (e) => {
    const candidates = getSearchCandidates();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.searchIndex = (state.searchIndex + 1) % Math.max(candidates.length, 1);
      renderSearchResults();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.searchIndex = (state.searchIndex - 1 + Math.max(candidates.length, 1)) % Math.max(candidates.length, 1);
      renderSearchResults();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const picked = candidates[state.searchIndex];
      if (picked) {
        closeSearchModal();
        navigateTo(/\.md$/i.test(picked.item.path) ? 'doc' : 'file', picked.item.path);
      }
    } else if (e.key === 'Escape') {
      closeSearchModal();
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.searchOpen) closeSearchModal();
      else openSearchModal();
    } else if (e.key === 'Escape') {
      if (state.searchOpen) {
        closeSearchModal();
      } else {
        const fsWrap = document.querySelector('.mermaid-wrap.is-fullscreen, .model-viewer-card.is-fullscreen');
        if (fsWrap) {
          fsWrap.classList.remove('is-fullscreen');
          const btn = fsWrap.querySelector('[data-zoom="expand"], #mv-fullscreen-btn');
          if (btn) {
            btn.textContent = btn.id === 'mv-fullscreen-btn' ? '全螢幕' : '展開';
            btn.classList.remove('is-active');
          }
        }
      }
    }
  });

  window.addEventListener('hashchange', () => {
    if (!state.tree) return;
    renderCurrentRoute();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.status) {
      checkForUpdates({ manual: false });
    }
  });
}

/* ---------- Boot ---------- */
initTheme();
bindEvents();
bootstrap(false);
