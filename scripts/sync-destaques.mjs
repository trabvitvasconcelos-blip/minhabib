import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!rawServiceAccount) {
  throw new Error("Secret FIREBASE_SERVICE_ACCOUNT não configurado.");
}

const serviceAccount = JSON.parse(rawServiceAccount);

const app = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount),
    });

const db = getFirestore(app);

function decodeXmlEntities(text = "") {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

async function fetchLatestVideo(playlistId) {
  const cleanId = String(playlistId || "").trim();
  if (!cleanId) return null;

  const url = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(cleanId)}`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const xml = await res.text();
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
  const entryXml = entryMatch?.[1] || xml;

  const videoId = entryXml.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
  const rawTitle = entryXml.match(/<title>([^<]+)<\/title>/)?.[1]?.trim() || "Vídeo em destaque";
  if (!videoId) return null;

  return {
    id: "video-destaque",
    label: "Vídeo",
    tipo: "video",
    url: `https://www.youtube.com/embed/${videoId}`,
    legenda: decodeXmlEntities(rawTitle),
  };
}

async function fetchBookHighlight(isbn) {
  const cleanIsbn = String(isbn || "").replace(/[^0-9X]/gi, "");
  if (cleanIsbn.length < 10) return null;

  const url = `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(cleanIsbn)}&jscmd=data&format=json`;
  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  const book = data[`ISBN:${cleanIsbn}`];
  if (!book) return null;

  const coverUrl = book.cover?.large || book.cover?.medium || book.cover?.small || "";
  if (!coverUrl) return null;

  const authors = (book.authors || []).map((a) => a.name).filter(Boolean).join(", ");
  return {
    id: "capa-mes",
    label: "Capa do Mês",
    tipo: "imagem",
    url: coverUrl,
    legenda: authors ? `${book.title} — ${authors}` : book.title || "Livro em destaque",
  };
}

async function fetchCatalogFallback() {
  const snap = await db.collection("catalogo").limit(5).get();
  if (snap.empty) return null;

  const docs = snap.docs.map((d) => d.data());
  const chosen = docs.find((b) => String(b.status || "").toLowerCase() === "lido") || docs[0];

  return {
    id: "catalogo-destaque",
    label: "Do Catálogo",
    tipo: "card",
    url: "./pages/catalogo.html",
    legenda: `${chosen.titulo || "Livro"} — ${chosen.autor || ""}`.trim(),
  };
}

async function main() {
  const menu = [];

  const videoItem = await fetchLatestVideo(process.env.YT_PLAYLIST_ID);
  if (videoItem) menu.push(videoItem);

  const bookItem = await fetchBookHighlight(process.env.ISBN_DESTAQUE);
  if (bookItem) menu.push(bookItem);

  if (!menu.length) {
    const fallback = await fetchCatalogFallback();
    if (fallback) menu.push(fallback);
  }

  if (!menu.length) {
    menu.push({
      id: "inicio-catalogo",
      label: "Catálogo",
      tipo: "card",
      url: "./pages/catalogo.html",
      legenda: "Explore a biblioteca",
    });
  }

  await db.collection("config").doc("home").set(
    {
      tema: {
        accent: "#2c6b5a",
        surface: "#fbf9f5",
      },
      menu,
      atualizadoEm: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  console.log(`config/home atualizado com ${menu.length} item(ns).`);
}

main().catch((err) => {
  console.error("Falha ao sincronizar destaques:", err);
  process.exit(1);
});
