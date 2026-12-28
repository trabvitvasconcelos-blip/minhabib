const STORAGE_KEY = 'biblioteca_pessoal_books_v1';
const CATALOG_VERSION = 1;

const CSV_COLUMNS = [
  'id',
  'autor',
  'titulo',
  'pais',
  'editora',
  'lancamento',
  'edicao',
  'paginas',
  'genero',
  'formato',
  'status',
  'avaliacao',
  'avaliacao_estrelas',
  'obs',
  'tags',
];

function toIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number.parseInt(String(val).replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

export function normalizeBook(raw = {}, index = 0) {
  const titulo = String(raw.titulo ?? raw.title ?? '').trim();
  const autor = String(raw.autor ?? raw.author ?? '-').trim() || '-';
  const formato = String(raw.formato ?? raw.format ?? '').trim();
  const status = String(raw.status ?? '').trim();
  const genero = String(raw.genero ?? raw.genre ?? '').trim();
  const editora = String(raw.editora ?? raw.publisher ?? '').trim();
  const pais = String(raw.pais ?? raw.country ?? '').trim();
  const obs = String(raw.obs ?? raw.notes ?? '').trim();

  const rawRating = raw.avaliacao ?? raw.rating;
  const starsFromText = String(raw.avaliacao_estrelas ?? '').match(/★/g)?.length;
  const avaliacao = Number.isFinite(Number(rawRating)) && rawRating !== ''
    ? Math.max(0, Math.min(5, Number(rawRating)))
    : (starsFromText ?? 0);

  const avaliacao_estrelas =
    String(raw.avaliacao_estrelas ?? '').trim() ||
    ('★'.repeat(avaliacao) + '☆'.repeat(5 - avaliacao));

  const tags = Array.isArray(raw.tags)
    ? raw.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof raw.tags === 'string' && raw.tags.trim()
      ? raw.tags.split('|').map((t) => t.trim()).filter(Boolean)
      : [];

  return {
    id: raw.id ?? index + 1,
    autor,
    titulo,
    pais,
    editora,
    lancamento: toIntOrNull(raw.lancamento ?? raw.year),
    edicao: toIntOrNull(raw.edicao ?? raw.editionYear),
    paginas: toIntOrNull(raw.paginas ?? raw.pages),
    genero,
    formato,
    status,
    avaliacao,
    avaliacao_estrelas,
    obs,
    tags,
    // aliases para módulos antigos que ainda leem em inglês
    title: titulo,
    author: autor,
    format: formato,
    genre: genero,
    publisher: editora,
    country: pais,
    pages: toIntOrNull(raw.paginas ?? raw.pages),
    notes: obs,
  };
}

export function normalizeCatalogPayload(data) {
  const rawItems = Array.isArray(data)
    ? data
    : Array.isArray(data?.items)
      ? data.items
      : [];
  return rawItems.map((item, idx) => normalizeBook(item, idx));
}

async function fetchJsonWithFallback(primaryUrl) {
  const candidates = [primaryUrl];
  if (primaryUrl.startsWith('./')) {
    candidates.push(primaryUrl.replace('./', '../'));
  } else if (primaryUrl.startsWith('../')) {
    candidates.push(primaryUrl.replace('../', './'));
  }

  let lastError;
  for (const candidate of [...new Set(candidates)]) {
    try {
      const res = await fetch(candidate, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error(`Falha ao carregar ${primaryUrl}`);
}

export async function loadInitialBooks(
  url = './data/catalogo.json',
  { forceReload = false } = {}
) {
  if (!forceReload) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const cachedItems = Array.isArray(parsed)
          ? parsed
          : (parsed?.version === CATALOG_VERSION && Array.isArray(parsed?.items) ? parsed.items : null);
        if (cachedItems && cachedItems.length > 0) {
          return cachedItems.map((b, i) => normalizeBook(b, i));
        }
      } catch {
        // ignora cache corrompido
      }
    }
  }

  const data = await fetchJsonWithFallback(url);
  const items = normalizeCatalogPayload(data);

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: CATALOG_VERSION, items })
  );
  return items;
}

export function clearCatalogCache() {
  localStorage.removeItem(STORAGE_KEY);
}

export function filterBooks(books, query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return books;

  return books.filter((b) => {
    const tags = Array.isArray(b.tags) ? b.tags.join(' ') : String(b.tags || '');
    const haystack = [
      b.titulo,
      b.title,
      b.autor,
      b.author,
      b.editora,
      b.pais,
      b.genero,
      b.formato,
      b.status,
      b.obs,
      b.isbn,
      b.location,
      tags,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function exportJSON(books, filename = 'catalogo-backup.json') {
  const normalized = normalizeCatalogPayload(books);
  const payload = {
    total: normalized.length,
    version: CATALOG_VERSION,
    items: normalized,
  };
  downloadFile(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
}

export function exportCSV(books, filename = 'catalogo-backup.csv') {
  const lines = [CSV_COLUMNS.join(',')];

  for (const raw of books) {
    const book = normalizeBook(raw);
    const row = CSV_COLUMNS.map((col) => {
      const val = col === 'tags' ? book.tags.join('|') : (book[col] ?? '');
      return `"${String(val).replaceAll('"', '""')}"`;
    });
    lines.push(row.join(','));
  }

  downloadFile(lines.join('\n'), filename, 'text/csv;charset=utf-8');
}

export async function importBooksFile(file) {
  const text = await file.text();
  let books;

  if (file.name.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text);
    books = normalizeCatalogPayload(parsed);
    if (!books.length) throw new Error('O JSON precisa conter uma lista ou objeto { items: [...] } com livros.');
  } else if (file.name.toLowerCase().endsWith('.csv')) {
    books = parseCSV(text);
  } else {
    throw new Error('Use um arquivo .json ou .csv.');
  }

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: CATALOG_VERSION, items: books })
  );
  return books;
}

function parseCSV(text) {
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
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());

  return rows.slice(1).map((cells, idx) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = cells[i] ?? '';
    });
    return normalizeBook({ ...obj, id: obj.id || `bk-import-${idx + 1}` }, idx);
  });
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
