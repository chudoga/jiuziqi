'use strict';

window.JiuziqiPersistence = (() => {
  const DB_NAME = 'jiuziqi-data-v1';
  const STORE_NAME = 'records';
  let opening = null;

  function open() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (opening) return opening;

    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
      request.onblocked = () => reject(new Error('IndexedDB is blocked'));
    }).catch(error => {
      opening = null;
      throw error;
    });

    return opening;
  }

  async function put(key, value) {
    try {
      const db = await open();
      if (!db) return;

      await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).put({
          key,
          value,
          updatedAt: Date.now()
        });
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('Write aborted'));
      });
    } catch (error) {}
  }

  async function restore(targetStore) {
    try {
      const db = await open();
      if (!db) return;

      const rows = await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });

      for (const row of rows) {
        if (row && typeof row.key === 'string' && !targetStore.has(row.key)) {
          targetStore.set(row.key, row.value);
        }
      }
    } catch (error) {}
  }

  return { put, restore };
})();