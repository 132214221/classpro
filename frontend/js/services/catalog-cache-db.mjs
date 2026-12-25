const DB_NAME = 'classpro_v2_cache';
const STORE_NAME = 'kv';
const DB_VERSION = 1;

let dbPromise = null;

function openCacheDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(resolve => {
        try {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
            req.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
    return dbPromise;
}

export async function idbGet(key) {
    const db = await openCacheDb();
    if (!db) return null;
    return new Promise(resolve => {
        try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function idbSet(key, value) {
    const db = await openCacheDb();
    if (!db) return;
    return new Promise(resolve => {
        try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(value, key);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        } catch {
            resolve();
        }
    });
}

export async function idbDeletePrefix(prefix) {
    const db = await openCacheDb();
    if (!db) return;
    return new Promise(resolve => {
        try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            const req = store.openKeyCursor();
            req.onsuccess = () => {
                const cursor = req.result;
                if (!cursor) return;
                if (String(cursor.key).startsWith(prefix)) store.delete(cursor.key);
                cursor.continue();
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        } catch {
            resolve();
        }
    });
}
