import { firebaseConfig, firebaseReady } from "./firebase-config.js";

const STORAGE_KEY = "luriane-lissa-state-v2";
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

const state = loadState();
const listeners = new Map();

export const dbReady = firebaseReady;
export const dbMode = firebaseReady ? "firebase" : "local";

function nowISO() { return new Date().toISOString(); }
function todayISO() { return new Date().toISOString().slice(0, 10); }

function loadState() {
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
      configs: mergeConfig(DEFAULT_CONFIG, parsed.configs || {}),
      professionals: parsed.professionals || [],
      clients: parsed.clients || [],
      services: parsed.services || [],
      products: parsed.products || [],
      appointments: parsed.appointments || [],
      comandas: parsed.comandas || [],
    };
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return loadState();
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function emit(name) {
  (listeners.get(name) || []).forEach((fn) => fn(snapshot(name)));
}

function snapshot(name) {
  if (name === "configs") return structuredClone(state.configs);
  return structuredClone(state[name] || []);
}

function mergeConfig(base, extra) {
  return {
    agenda: { ...base.agenda, ...(extra?.agenda || {}) },
    fees: { ...base.fees, ...(extra?.fees || {}) },
  };
}

export function onCollection(name, callback) {
  const arr = listeners.get(name) || [];
  arr.push(callback);
  listeners.set(name, arr);
  callback(snapshot(name));
  return () => {
    listeners.set(name, (listeners.get(name) || []).filter((fn) => fn !== callback));
  };
}

export async function upsertRecord(name, id, data) {
  if (name === "configs") {
    state.configs = mergeConfig(DEFAULT_CONFIG, data);
    persist();
    emit("configs");
    return "configs";
  }
  const list = state[name];
  const now = nowISO();
  const existingIndex = id ? list.findIndex((item) => item.id === id) : -1;
  const record = { ...data, id: id || crypto.randomUUID(), updatedAt: now, createdAt: data.createdAt || now };
  if (existingIndex >= 0) list[existingIndex] = { ...list[existingIndex], ...record };
  else list.unshift(record);
  persist();
  emit(name);
  return record.id;
}

export async function patchRecord(name, id, data) {
  if (name === "configs") return;
  const list = state[name];
  const index = list.findIndex((item) => item.id === id);
  if (index >= 0) {
    list[index] = { ...list[index], ...data, updatedAt: nowISO() };
    persist();
    emit(name);
  }
}

export async function deleteRecord(name, id) {
  if (name === "configs") return;
  state[name] = state[name].filter((item) => item.id !== id);
  persist();
  emit(name);
}

export function getState() {
  return structuredClone(state);
}

export function getDefaults() {
  return structuredClone(DEFAULT_CONFIG);
}

export function isFirebaseReady() {
  return firebaseReady;
}
