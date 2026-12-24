export async function loadRadar(url = './data/radar.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url}`);
  return res.json();
}

export function buildGoogleNewsUrl(query) {
  const encoded = encodeURIComponent(query.trim());
  return `https://news.google.com/search?q=${encoded}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
}

export function buildGoogleSearchUrl(query) {
  const encoded = encodeURIComponent(query.trim());
  return `https://www.google.com/search?q=${encoded}`;
}

/**
 * Renderiza um iframe com detecção simples de bloqueio/timeout
 * e ativa automaticamente o fallback visual.
 */
export function mountIframeWithFallback(container, embedConfig) {
  container.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'radar-embed';

  const iframe = document.createElement('iframe');
  iframe.src = embedConfig.url;
  iframe.title = embedConfig.title;
  iframe.loading = 'lazy';
  iframe.referrerPolicy = 'no-referrer';
  iframe.style.width = '100%';
  iframe.style.height = '320px';
  iframe.style.border = '1px solid #ddd';
  iframe.style.borderRadius = '8px';

  const fallback = document.createElement('div');
  fallback.className = 'radar-fallback';
  fallback.hidden = true;
  fallback.innerHTML = `
    <p><strong>${escapeHtml(embedConfig.title)}</strong> não pôde ser exibido em quadro.</p>
    <p><small>${escapeHtml(embedConfig.fallbackNote || 'Restrição de incorporação do site de origem.')}</small></p>
    <a href="${escapeAttr(embedConfig.url)}" target="_blank" rel="noopener noreferrer">Abrir em nova aba</a>
  `;

  let settled = false;
  const triggerFallback = () => {
    if (settled) return;
    settled = true;
    iframe.hidden = true;
    fallback.hidden = false;
  };

  iframe.addEventListener('error', triggerFallback);
  const timer = setTimeout(triggerFallback, 3500);

  iframe.addEventListener('load', () => {
    clearTimeout(timer);
  });

  wrapper.append(iframe, fallback);
  container.appendChild(wrapper);
}

export function pickRandomWishOrBook(books = []) {
  if (!books.length) return null;
  const wishes = books.filter((b) => b.bucket === 'desejos');
  const pool = wishes.length ? wishes : books;
  return pool[Math.floor(Math.random() * pool.length)];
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
