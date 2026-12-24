const STORAGE_KEY = 'biblioteca_pessoal_books_v1';
const CSV_COLUMNS = ['id', 'title', 'author', 'format', 'bucket', 'status', 'location', 'isbn', 'tags'];

export async function loadInitialBooks(url = './data/books.json') {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // ignora cache corrompido e lê o JSON base
    }
  }

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url}`);
  const data = await res.json();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  return data;
}

export function filterBooks(books, query = '') {
  const q = query.trim().toLowerCase();
  if (!q) return books;

  return books.filter((b) => {
    const tags = Array.isArray(b.tags) ? b.tags.join(' ') : String(b.tags || '');
    const haystack = [b.title, b.author, b.isbn, b.format, b.status, b.location, tags]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function exportJSON(books, filename = 'biblioteca-backup.json') {
  downloadFile(JSON.stringify(books, null, 2), filename, 'application/json;charset=utf-8');
}

export function exportCSV(books, filename = 'biblioteca-backup.csv') {
  const lines = [CSV_COLUMNS.join(',')];

  for (const book of books) {
    const row = CSV_COLUMNS.map((col) => {
      const val = col === 'tags' && Array.isArray(book[col]) ? book[col].join('|') : (book[col] ?? '');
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
    if (!Array.isArray(parsed)) throw new Error('O JSON precisa ser uma lista de livros.');
    books = parsed;
  } else if (file.name.toLowerCase().endsWith('.csv')) {
    books = parseCSV(text);
  } else {
    throw new Error('Use um arquivo .json ou .csv.');
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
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
    obj.id = obj.id || `bk-import-${idx + 1}`;
    obj.tags = typeof obj.tags === 'string' && obj.tags.trim()
      ? obj.tags.split('|').map((t) => t.trim()).filter(Boolean)
      : [];
    return obj;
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
