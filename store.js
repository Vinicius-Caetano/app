import { firebaseConfig, firebaseReady } from "./firebase-config.js";
import { initializeApp, getApp, getApps } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

const APP_ID = "lunara-studio-premium";
const STORAGE_KEY = `${APP_ID}:fallback-state`;
const DEFAULT_CONFIG = {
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

const SAMPLE = {
  professionals: [
    { id: "pro-1", name: "Luna Martins", phone: "(34) 99999-1111", birthDate: "1993-05-18", commissionPercent: 40 },
    { id: "pro-2", name: "Sofia Alves", phone: "(34) 99999-2222", birthDate: "1991-09-02", commissionPercent: 35 },
  ],
  clients: [
    { id: "cli-1", name: "Marina Costa", phone: "(34) 98888-1001", birthDate: "1997-03-11", preferences: "Cores quentes e atendimento silencioso" },
    { id: "cli-2", name: "Helena Duarte", phone: "(34) 98888-1002", birthDate: "1989-12-24", preferences: "Agenda cedo e café sem açúcar" },
  ],
  services: [
    { id: "srv-1", name: "Escova Premium", durationMinutes: 90, price: 120 },
    { id: "srv-2", name: "Coloração Glow", durationMinutes: 120, price: 240 },
  ],
  products: [
    { id: "prd-1", name: "Shampoo Repair", quantity: 8, buyPrice: 28, salePrice: 59, commissionValue: 5 },
  ],
  appointments: [
    {
      id: "app-1",
      date: todayISO(),
      startTime: "10:00",
      endTime: "11:30",
      professionalId: "pro-1",
      clientId: "cli-1",
      guestName: "",
      serviceId: "srv-1",
      productId: "",
      status: "scheduled",
      fitIn: false,
      paymentMethod: "credito",
      installments: 2,
      feePayer: "cliente",
      notes: "Preferência por ondas leves",
      createdAt: nowISO(),
      updatedAt: nowISO(),
    },
    {
      id: "app-2",
      date: todayISO(),
      startTime: "14:00",
      endTime: "16:00",
      professionalId: "pro-2",
      clientId: "cli-2",
      guestName: "",
      serviceId: "srv-2",
      productId: "",
      status: "done",
      fitIn: false,
      paymentMethod: "pix",
      installments: 1,
      feePayer: "empresa",
      notes: "Finalizado e registrado",
      createdAt: nowISO(),
      updatedAt: nowISO(),
    },
  ],
  comandas: [
    {
      id: "ord-1",
      date: todayISO(),
      professionalId: "pro-1",
      clientId: "cli-1",
      guestName: "",
      serviceId: "srv-1",
      productId: "prd-1",
      productQty: 1,
      status: "open",
      paymentMethod: "credito",
      installments: 2,
      feePayer: "cliente",
      notes: "Comanda aberta",
      createdAt: nowISO(),
      updatedAt: nowISO(),
    },
  ],
};

const dbApp = firebaseReady ? getApps().length ? getApp() : initializeApp(firebaseConfig) : null;
export const db = dbApp ? getFirestore(dbApp) : null;
const fallback = loadFallbackState();
const localSubs = new Map();

function nowISO() {
  return new Date().toISOString();
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadFallbackState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const seed = {
      configs: DEFAULT_CONFIG,
      professionals: SAMPLE.professionals,
      clients: SAMPLE.clients,
      services: SAMPLE.services,
      products: SAMPLE.products,
      appointments: SAMPLE.appointments,
      comandas: SAMPLE.comandas,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      configs: parsed.configs || DEFAULT_CONFIG,
      professionals: parsed.professionals || [],
      clients: parsed.clients || [],
      services: parsed.services || [],
      products: parsed.products || [],
      appointments: parsed.appointments || [],
      comandas: parsed.comandas || [],
    };
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return loadFallbackState();
  }
}

function persistFallback() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback));
}

function collectionData(name) {
  if (name === "configs") return fallback.configs;
  return fallback[name] || [];
}

function setCollectionData(name, value) {
  if (name === "configs") fallback.configs = value;
  else fallback[name] = value;
  persistFallback();
  notifyLocal(name);
}

function notifyLocal(name) {
  const listeners = localSubs.get(name) || [];
  const payload = name === "configs" ? { ...fallback.configs } : [...collectionData(name)];
  listeners.forEach((cb) => cb(payload));
}

export function onCollection(name, callback) {
  if (db) {
    const q = query(collection(db, name), orderBy("updatedAt", "desc"));
    return onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(rows);
    });
  }
  const bucket = localSubs.get(name) || [];
  bucket.push(callback);
  localSubs.set(name, bucket);
  callback(name === "configs" ? { ...fallback.configs } : [...collectionData(name)]);
  return () => {
    const next = (localSubs.get(name) || []).filter((cb) => cb !== callback);
    localSubs.set(name, next);
  };
}

export async function upsertRecord(name, id, data) {
  const payload = {
    ...data,
    updatedAt: db ? serverTimestamp() : nowISO(),
  };
  if (db) {
    const ref = doc(db, name, id || crypto.randomUUID());
    await setDoc(ref, { ...payload, createdAt: payload.createdAt || serverTimestamp() }, { merge: true });
    return ref.id;
  }
  const rows = [...collectionData(name)];
  const next = id ? rows.findIndex((item) => item.id === id) : -1;
  const record = {
    ...data,
    id: id || crypto.randomUUID(),
    createdAt: rows[next]?.createdAt || nowISO(),
    updatedAt: nowISO(),
  };
  if (name === "configs") {
    setCollectionData(name, { ...collectionData(name), ...data });
    return "configs";
  }
  if (next >= 0) rows[next] = { ...rows[next], ...record };
  else rows.unshift(record);
  setCollectionData(name, rows);
  return record.id;
}

export async function deleteRecord(name, id) {
  if (db) {
    await deleteDoc(doc(db, name, id));
    return;
  }
  if (name === "configs") return;
  setCollectionData(name, collectionData(name).filter((item) => item.id !== id));
}

export async function patchRecord(name, id, data) {
  if (db) {
    await updateDoc(doc(db, name, id), { ...data, updatedAt: serverTimestamp() });
    return;
  }
  const rows = [...collectionData(name)];
  const index = rows.findIndex((item) => item.id === id);
  if (index >= 0) {
    rows[index] = { ...rows[index], ...data, updatedAt: nowISO() };
    setCollectionData(name, rows);
  }
}

export function getFirebaseState() {
  return firebaseReady;
}

export function getConfigDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
}

export function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value));
}
