const STORAGE_KEY = 'biblioteca_pessoal_books_v1';
const CATALOG_VERSION = 1;

export const CATALOG_CSV_HEADERS = [
  'Autor',
  'Título',
  'País',
  'Editora',
  'Lançamento',
  'Edição',
  'Páginas',
  'Gênero',
  'Formato',
  'Status',
  'Avaliação',
  'OBS',
];

const HEADER_ALIASES = {
  autor: 'autor',
  author: 'autor',
  titulo: 'titulo',
  título: 'titulo',
  title: 'titulo',
  pais: 'pais',
  país: 'pais',
  country: 'pais',
  editora: 'editora',
  publisher: 'editora',
  lancamento: 'lancamento',
  lançamento: 'lancamento',
  year: 'lancamento',
  edicao: 'edicao',
  edição: 'edicao',
  edition: 'edicao',
  paginas: 'paginas',
  páginas: 'paginas',
  pages: 'paginas',
  genero: 'genero',
  gênero: 'genero',
  genre: 'genero',
  formato: 'formato',
  format: 'formato',
  status: 'status',
  avaliacao: 'avaliacao_estrelas',
  avaliação: 'avaliacao_estrelas',
  rating: 'avaliacao_estrelas',
  obs: 'obs',
  observacao: 'obs',
  observação: 'obs',
  notes: 'obs',
  tags: 'tags',
  id: 'id',
};

function cleanText(val) {
  const s = String(val ?? '').trim();
  return /^(nan|null|none|undefined)$/i.test(s) ? '' : s;
}

function toIntOrNull(val) {
  const s = cleanText(val);
  if (!s) return null;
  const num = Number(s.replace(',', '.'));
  if (Number.isFinite(num)) return Math.trunc(num);
  const digits = Number.parseInt(s.replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(digits) ? digits : null;
}

function normalizeStars(rawStars, numericRating) {
  const text = cleanText(rawStars);
  const filledFromText = (text.match(/★/g) || []).length;
  const hasNumeric =
    numericRating !== undefined &&
    numericRating !== null &&
    cleanText(numericRating) !== '';
  const rating = hasNumeric
    ? Math.max(0, Math.min(5, Math.trunc(Number(numericRating) || 0)))
    : Math.max(0, Math.min(5, filledFromText));

  const stars =
    text.length === 5 && /^[★☆]{5}$/.test(text)
      ? text
      : '★'.repeat(rating) + '☆'.repeat(5 - rating);

  return { avaliacao: rating, avaliacao_estrelas: stars };
}

export function normalizeBook(raw = {}, index = 0) {
  const autor = cleanText(raw.autor ?? raw.Autor ?? raw.author) || '-';
  const titulo = cleanText(raw.titulo ?? raw.Título ?? raw.title);
  const pais = cleanText(raw.pais ?? raw.País ?? raw.country);
  const editora = cleanText(raw.editora ?? raw.Editora ?? raw.publisher);
  const lancamento = toIntOrNull(raw.lancamento ?? raw.Lançamento ?? raw.year);
  const edicao = toIntOrNull(raw.edicao ?? raw.Edição ?? raw.edition);
  const paginas = toIntOrNull(raw.paginas ?? raw.Páginas ?? raw.pages);
  const genero = cleanText(raw.genero ?? raw.Gênero ?? raw.genre);
  const formato = cleanText(raw.formato ?? raw.Formato ?? raw.format);
  const status = cleanText(raw.status ?? raw.Status);
  const obs = cleanText(raw.obs ?? raw.OBS ?? raw.notes);

  const { avaliacao, avaliacao_estrelas } = normalizeStars(
    raw.avaliacao_estrelas ?? raw.Avaliação ?? raw.avaliacao,
    raw.avaliacao
  );

  const tags = Array.isArray(raw.tags)
    ? raw.tags.map(cleanText).filter(Boolean)
    : cleanText(raw.tags)
      ? cleanText(raw.tags).split('|').map(cleanText).filter(Boolean)
      : [];

  return {
    id: raw.id ?? index + 1,
    autor,
    titulo,
    pais,
    editora,
    lancamento,
    edicao,
    paginas,
    genero,
    formato,
    status,
    avaliacao,
    avaliacao_estrelas,
    obs,
    tags,
    // aliases para compatibilidade com módulos antigos
    title: titulo,
    author: autor,
    format: formato,
    genre: genero,
    publisher: editora,
    country: pais,
    pages: paginas,
    notes: obs,
  };
}

export function normalizeCatalogPayload(data) {
  const rawItems = Array.isArray(data)
    ? data
    : Array.isArray(data?.items)
      ? data.items
      : [];

  return rawItems
    .map((item, idx) => normalizeBook(item, idx))
    .filter((b) => {
      const isHeaderRow =
        b.autor.toLowerCase() === 'autor' && /^t[ií]tulo$/i.test(b.titulo);
      const isTitleBanner =
        b.autor.toLowerCase() === 'minha biblioteca' && !b.titulo;
      return !isHeaderRow && !isTitleBanner && (b.titulo || (b.autor && b.autor !== '-'));
    });
}

function writeStorage(items, { onQuotaError } = {}) {
  const payload = {
    version: CATALOG_VERSION,
    updatedAt: new Date().toISOString(),
    items,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error('Erro ao salvar catálogo no localStorage:', err);
    if (typeof onQuotaError === 'function') onQuotaError(err);
    return false;
  }
}

export function clearCatalogCache() {
  localStorage.removeItem(STORAGE_KEY);
}

function buildCatalogCandidates(primaryUrl) {
  const candidates = [];
  const pushUnique = (u) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };

  // 1. Relativo ao próprio js/io.js -> garante ../data/catalogo.json em subpastas (GitHub Pages)
  try {
    pushUnique(new URL('../data/catalogo.json', import.meta.url).href);
  } catch {
    // ignora fora de contexto ESM
  }

  // 2. Caminho explícito informado pela página
  pushUnique(primaryUrl);

  // 3. Inverso simples (./ <-> ../)
  if (primaryUrl.startsWith('./')) {
    pushUnique(primaryUrl.replace('./', '../'));
  } else if (primaryUrl.startsWith('../')) {
    pushUnique(primaryUrl.replace('../', './'));
  }

  return candidates;
}

async function fetchJsonWithFallback(primaryUrl) {
  const candidates = buildCatalogCandidates(primaryUrl);
  const errors = [];

  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, { cache: 'no-store' });
      if (!res.ok) {
        errors.push(`${candidate} -> HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();
      return JSON.parse(text);
    } catch (err) {
      errors.push(`${candidate} -> ${err?.message || err}`);
    }
  }

  throw new Error(`Falha ao carregar catálogo. Tentativas: ${errors.join(' | ')}`);
}

export async function loadInitialBooks(
  url = '../data/catalogo.json',
  { forceReload = false, preferRemote = false } = {}
) {
  if (!forceReload && !preferRemote) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const cachedItems = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.items)
            ? parsed.items
            : null;
        if (cachedItems && cachedItems.length > 0) {
          return normalizeCatalogPayload(cachedItems);
        }
      } catch {
        // ignora cache corrompido
      }
    }
  }

  const data = await fetchJsonWithFallback(url);
  const items = normalizeCatalogPayload(data);
  if (items.length > 0) {
    writeStorage(items);
  }
  return items;
}

export async function resetCatalogToBase(url = '../data/catalogo.json') {
  clearCatalogCache();
  return loadInitialBooks(url, { forceReload: true, preferRemote: true });
}

export function nextBookId(books = []) {
  const maxId = books.reduce((acc, b) => {
    const n = Number(b?.id);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  return maxId + 1;
}

export function upsertBook(books = [], inputBook = {}, options = {}) {
  const normalized = normalizeBook(inputBook, books.length);
  const exists = books.some((b) => String(b.id) === String(normalized.id));

  const nextBooks = exists
    ? books.map((b) => (String(b.id) === String(normalized.id) ? normalized : b))
    : [...books, normalized];

  writeStorage(nextBooks, options);
  return nextBooks;
}

export function removeBook(books = [], bookId, options = {}) {
  const nextBooks = books.filter((b) => String(b.id) !== String(bookId));
  writeStorage(nextBooks, options);
  return nextBooks;
}

export function filterBooks(books = [], query = '') {
  const q = cleanText(query).toLowerCase();
  if (!q) return books;

  return books.filter((b) => {
    const tags = Array.isArray(b.tags) ? b.tags.join(' ') : cleanText(b.tags);
    const haystack = [
      b.titulo,
      b.autor,
      b.editora,
      b.pais,
      b.genero,
      b.formato,
      b.status,
      b.obs,
      tags,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function exportJSON(books = [], filename = 'catalogo.json') {
  const items = normalizeCatalogPayload(books);
  const payload = {
    total: items.length,
    version: CATALOG_VERSION,
    updatedAt: new Date().toISOString(),
    items,
  };
  downloadFile(
    JSON.stringify(payload, null, 2),
    filename,
    'application/json;charset=utf-8'
  );
}

export function exportCSV(books = [], filename = 'catalogo - Minha Biblioteca.csv') {
  const lines = [
    'MINHA BIBLIOTECA,,,,,,,,,,,',
    CATALOG_CSV_HEADERS.join(','),
  ];

  for (const raw of books) {
    const b = normalizeBook(raw);
    const cells = [
      b.autor,
      b.titulo,
      b.pais,
      b.editora,
      b.lancamento ?? '',
      b.edicao ?? '',
      b.paginas ?? '',
      b.genero,
      b.formato,
      b.status,
      b.avaliacao_estrelas,
      b.obs,
    ];
    lines.push(
      cells.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')
    );
  }

  downloadFile(lines.join('\n'), filename, 'text/csv;charset=utf-8');
}

export async function importBooksFile(file, options = {}) {
  const text = await file.text();
  let books;

  if (file.name.toLowerCase().endsWith('.json')) {
    books = normalizeCatalogPayload(JSON.parse(text));
    if (!books.length) {
      throw new Error('O JSON precisa conter uma lista ou objeto { items: [...] } com livros.');
    }
  } else if (file.name.toLowerCase().endsWith('.csv')) {
    books = parseCatalogCSV(text);
    if (!books.length) {
      throw new Error('Nenhum livro válido encontrado no CSV.');
    }
  } else {
    throw new Error('Use um arquivo .json ou .csv.');
  }

  writeStorage(books, options);
  return books;
}

function splitCSVRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"' && inQuotes && next === '"') {
      cell += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell);
      if (row.some((c) => cleanText(c) !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((c) => cleanText(c) !== '')) rows.push(row);
  }
  return rows;
}

export function parseCatalogCSV(text) {
  const rows = splitCSVRows(String(text || '').replace(/^\uFEFF/, ''));
  if (!rows.length) return [];

  const headerIdx = rows.findIndex((r) => {
    const c0 = cleanText(r[0]).toLowerCase();
    const c1 = cleanText(r[1]).toLowerCase();
    return c0 === 'autor' && (c1 === 'título' || c1 === 'titulo' || c1 === 'title');
  });

  const hasHeader = headerIdx >= 0;
  const headers = hasHeader ? rows[headerIdx].map((h) => cleanText(h).toLowerCase()) : null;
  const dataRows = hasHeader ? rows.slice(headerIdx + 1) : rows;

  const items = [];
  for (const cells of dataRows) {
    const record = {};

    if (headers) {
      headers.forEach((h, i) => {
        const key = HEADER_ALIASES[h] || h;
        if (key) record[key] = cells[i] ?? '';
      });
    } else {
      record.autor = cells[0] ?? '';
      record.titulo = cells[1] ?? '';
      record.pais = cells[2] ?? '';
      record.editora = cells[3] ?? '';
      record.lancamento = cells[4] ?? '';
      record.edicao = cells[5] ?? '';
      record.paginas = cells[6] ?? '';
      record.genero = cells[7] ?? '';
      record.formato = cells[8] ?? '';
      record.status = cells[9] ?? '';
      record.avaliacao_estrelas = cells[10] ?? '';
      record.obs = cells[11] ?? '';
    }

    const cAutor = cleanText(record.autor);
    const cTitulo = cleanText(record.titulo);
    if (!cAutor && !cTitulo) continue;
    if (cAutor.toLowerCase() === 'autor' && /^t[ií]tulo$/i.test(cTitulo)) continue;

    items.push(normalizeBook({ ...record, id: items.length + 1 }, items.length));
  }

  return items;
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export async function saveCatalogToRepo(books, { owner, repo, token }) {
  const items = normalizeCatalogPayload(books);
  const payload = {
    total: items.length,
    version: CATALOG_VERSION,
    items,
  };

  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event_type: 'update-catalogo',
        client_payload: {
          payload_b64: toBase64Utf8(JSON.stringify(payload)),
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Falha ao salvar no GitHub (${res.status}): ${errText}`);
  }
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
