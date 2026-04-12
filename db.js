import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

export const SETTINGS_DEFAULTS = {
  agenda: {
    startHour: "09:00",
    endHour: "19:00",
    intervalMinutes: 30,
    showLunchBlock: true,
    lunchStart: "12:00",
    lunchEnd: "13:00",
  },
  fees: {
    pix: { rate: 0, passedToClient: false, installments: 1, installmentRate: 0 },
    dinheiro: { rate: 0, passedToClient: false, installments: 1, installmentRate: 0 },
    debito: { rate: 1.5, passedToClient: true, installments: 1, installmentRate: 0 },
    credito: { rate: 3.99, passedToClient: true, installments: 6, installmentRate: 0.85 },
  },
};

export function hasFirebaseConfig() {
  return !Object.values(firebaseConfig).some((value) => String(value).includes("COLE_"));
}

export function initFirebase() {
  if (!hasFirebaseConfig()) {
    throw new Error("Preencha firebase-config.js com os dados do seu projeto Firebase.");
  }
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  const db = getFirestore(app);
  return db;
}

export function listenDoc(db, path, onData) {
  const ref = doc(db, ...path.split("/"));
  return onSnapshot(ref, (snap) => {
    onData(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  });
}

export function listenCollection(db, name, onData) {
  const q = query(collection(db, name), orderBy("updatedAt", "desc"));
  return onSnapshot(q, (snap) => {
    onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function ensureSettings(db) {
  const ref = doc(db, "settings", "main");
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, SETTINGS_DEFAULTS);
  }
}

export async function saveDoc(db, collectionName, id, data) {
  const now = serverTimestamp();
  if (id) {
    await updateDoc(doc(db, collectionName, id), { ...data, updatedAt: now });
    return id;
  }
  const ref = await addDoc(collection(db, collectionName), { ...data, createdAt: now, updatedAt: now });
  return ref.id;
}

export async function saveSettings(db, data) {
  await setDoc(doc(db, "settings", "main"), data, { merge: true });
}

export async function removeDoc(db, collectionName, id) {
  await deleteDoc(doc(db, collectionName, id));
}
