import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';

const firebaseConfig = {
  apiKey: 'SUA_API_KEY',
  authDomain: 'SEU_PROJETO.firebaseapp.com',
  projectId: 'SEU_PROJECT_ID',
  storageBucket: 'SEU_PROJETO.firebasestorage.app',
  messagingSenderId: 'SEU_SENDER_ID',
  appId: 'SEU_APP_ID',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export function watchCollection(colName, onData, onError) {
  return onSnapshot(
    collection(db, colName),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(items);
    },
    onError
  );
}

export async function upsertDoc(colName, item) {
  const id = String(item.id ?? Date.now());
  const { id: _ignore, ...rest } = item;
  await setDoc(
    doc(db, colName, id),
    { ...rest, updatedAt: serverTimestamp() },
    { merge: true }
  );
  return id;
}

export async function removeDoc(colName, id) {
  await deleteDoc(doc(db, colName, String(id)));
}

export async function moveWishToCatalog(wish) {
  const batch = writeBatch(db);
  const catalogRef = doc(collection(db, 'catalogo'));
  const wishRef = doc(db, 'desejos', String(wish.id));

  batch.set(catalogRef, {
    autor: wish.autor || '',
    titulo: wish.titulo || '',
    pais: '',
    editora: '',
    lancamento: wish.edicao || null,
    edicao: wish.edicao || null,
    paginas: null,
    genero: wish.genero || '',
    formato: wish.formato === 'Tanto faz' ? '' : (wish.formato || ''),
    status: 'Quero Ler',
    avaliacao: 0,
    avaliacao_estrelas: '☆☆☆☆☆',
    obs: wish.obs || '',
    tags: [],
    updatedAt: serverTimestamp(),
  });
  batch.delete(wishRef);

  await batch.commit();
}

export const loginEmail = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const logout = () => signOut(auth);
export const watchAuth = (cb) => onAuthStateChanged(auth, cb);
