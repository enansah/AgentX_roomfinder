// Saves data on this phone. Rooms with photos can be large, so they go in IndexedDB
// (much more space than localStorage). Small things (saved room ids) use localStorage.
const DB_NAME = 'agentx';
const STORE = 'kv';
const memory = new Map(); // fallback when the browser blocks storage

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function load(key, fallback) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? fallback);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return memory.has(key) ? memory.get(key) : fallback;
  }
}

export async function save(key, value) {
  memory.set(key, value);
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

export function loadSmall(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveSmall(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* blocked: kept for this visit only */
  }
}
