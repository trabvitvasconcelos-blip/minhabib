const RADAR_CACHE_KEY = 'biblioteca_pessoal_radar_cache_v1';

export async function loadRadar(url = './data/radar.json') {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return normalizeRadarData(data);
  } catch (err) {
    const cached = readCache();
    if (cached) return { ...cached, _fromCache: true };
    return {
      updatedAt: '',
      spotlight: null,
      embeds: [],
      feeds: [],
      items: [],
      _error: err.message
    };
  }
}

export function normalizeRadarData(raw = {}) {
  const items = Array.isArray(raw.items) ? raw.items.map(normalizeItem) : [];
  return {
    updatedAt: raw.updatedAt || '',
    spotlight: raw.spotlight || null,
    embeds: Array.isArray(raw.embeds) ? raw.embeds : [],
    feeds: Array.isArray(raw.feeds) ? raw.feeds : [],
    items
  };
}

function normalizeItem(item = {}) {
  return {
    title: String(item.title || 'Sem título').trim(),
    source: String(item.source || 'Curadoria').trim(),
    category: String(item.category || 'geral').toLowerCase().trim(),
    publishedAt: String(item.publishedAt || '').trim(),
    url: isSafeUrl(item.url) ? item.url : '#',
    note: String(item.note || '').trim()
  };
}

export function buildGoogleNewsUrl(query) {
  const q = String(query || '').trim();
  if (!q) return 'https://news.google.com/?hl=pt-BR&gl=BR&ceid=BR:pt-419';
  return `https://news.google.com/search?q=${encodeURIComponent(q)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
}

export function buildGoogleSearchUrl(query) {
  const q = String(query || '').trim();
  if (!q) return 'https://www.google.com/';
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

export function getEditorialPresets() {
  return [
    { label: 'Lançamentos da semana', query: 'livros lançamentos editoras brasil' },
    { label: 'Mercado editorial', query: 'mercado editorial brasil vendas livros' },
    { label: 'Prêmios literários', query: 'prêmio jabuti oceanos literatura' },
    { label: 'Adaptações', query: 'livro adaptação filme série streaming' }
  ];
}

export function filterRadarItems(items = [], { category = 'todos', query = '' } = {}) {
  const q = query.trim().toLowerCase();

  return [...items]
    .filter((item) => {
      const catOk = category === 'todos' || item.category === category;
      if (!catOk) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.source} ${item.category} ${item.note}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
}

/**
 * Busca feeds RSS/Atom via endpoint JSON (ex.: rss2json ou proxy próprio)
 * e mescla com os itens locais sem duplicar URLs.
 */
export async function fetchExternalFeedItems(feedConfigs = [], { timeoutMs = 5000 } = {}) {
  const collected = [];

  for (const feed of feedConfigs) {
    if (!feed?.proxyUrl) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(feed.proxyUrl, { signal: controller.signal });
      if (!res.ok) continue;
      const data = await res.json();
      const entries = Array.isArray(data.items) ? data.items : [];

      for (const entry of entries) {
        collected.push(normalizeItem({
          title: entry.title,
          source: feed.source || data.feed?.title || 'RSS',
          category: feed.category || 'lancamentos',
          publishedAt: (entry.pubDate || '').slice(0, 10),
          url: entry.link,
          note: stripHtml(entry.description || '').slice(0, 180)
        }));
      }
    } catch {
      // Falha silenciosa por feed para não derrubar o radar
    } finally {
      clearTimeout(timer);
    }
  }

  return collected;
}

export function mergeRadarItems(localItems = [], externalItems = []) {
  const map = new Map();
  for (const item of [...localItems, ...externalItems]) {
    const key = item.url !== '#' ? item.url : `${item.title}::${item.publishedAt}`;
    if (!map.has(key)) map.set(key, item);
  }
  return Array.from(map.values());
}

/**
 * Renderiza embed apenas quando explicitamente marcado como permitido (allowIframe: true),
 * evitando falso-positivo do evento `load` em sites que bloqueiam framing.
 */
export function mountRadarEmbed(container, embedConfig) {
  container.innerHTML = '';
  if (!embedConfig) return;

  const safeUrl = isSafeUrl(embedConfig.url) ? embedConfig.url : '#';
  const title = escapeHtml(embedConfig.title || 'Radar externo');
  const note = escapeHtml(
    embedConfig.fallbackNote ||
    'Este portal bloqueia exibição em iframe; abra em nova aba para ver os resultados.'
  );

  const fallbackBox = document.createElement('div');
  fallbackBox.className = 'radar-fallback';
  fallbackBox.innerHTML = `
    <p><strong>${title}</strong></p>
    <p><small>${note}</small></p>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
      <a class="btn primary" href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">Abrir em nova aba</a>
      ${embedConfig.allowIframe ? '<button type="button" class="btn js-try-embed">Carregar quadro</button>' : ''}
    </div>
  `;

  container.appendChild(fallbackBox);

  const tryBtn = fallbackBox.querySelector('.js-try-embed');
  if (tryBtn && safeUrl !== '#') {
    tryBtn.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.src = safeUrl;
      iframe.title = embedConfig.title || 'Embed';
      iframe.loading = 'lazy';
      iframe.referrerPolicy = 'no-referrer';
      iframe.style.width = '100%';
      iframe.style.height = '320px';
      iframe.style.border = '1px solid var(--border, #ddd)';
      iframe.style.borderRadius = '8px';
      fallbackBox.replaceWith(iframe);
    });
  }
}

export function pickNextRead(books = [], { preferWishes = true, recentIds = [] } = {}) {
  if (!Array.isArray(books) || !books.length) return null;

  const wishes = books.filter((b) => b.bucket === 'desejos');
  let pool = preferWishes && wishes.length ? wishes : books;

  const withoutRecent = pool.filter((b) => !recentIds.includes(b.id));
  if (withoutRecent.length) pool = withoutRecent;

  return pool[Math.floor(Math.random() * pool.length)];
}

export function saveRadarCache(data) {
  try {
    localStorage.setItem(RADAR_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignora quota cheia
  }
}

function readCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(RADAR_CACHE_KEY) || 'null');
    return raw?.data ? normalizeRadarData(raw.data) : null;
  } catch {
    return null;
  }
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function stripHtml(html = '') {
  return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeAttr(value = '') {
  return escapeHtml(value).replaceAll("'", '&#39;');
}
