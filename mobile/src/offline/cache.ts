import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

const DATABASE_NAME = 'ekusa-offline.db';
const DATABASE_KEY_NAME = 'ekusa.offline.database-key.v1';
const WEB_DATABASE_NAME = 'ekusa-offline-cache';
const WEB_STORE_NAME = 'responses';

type CacheEntry = {
  key: string;
  scope: string;
  path: string;
  value: string;
  updatedAt: number;
};

let nativeDatabase: Promise<SQLite.SQLiteDatabase> | null = null;
let webDatabase: Promise<IDBDatabase> | null = null;

function cacheKey(scope: string, path: string) {
  return `${scope}\u0000${path}`;
}

function getWebDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('Persistent offline storage is unavailable in this browser.'));
  }
  if (!webDatabase) {
    webDatabase = new Promise((resolve, reject) => {
      const request = indexedDB.open(WEB_DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(WEB_STORE_NAME, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Unable to open browser offline storage.'));
    });
  }
  return webDatabase;
}

function withWebStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return getWebDatabase().then(database => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(WEB_STORE_NAME, mode);
    const request = operation(transaction.objectStore(WEB_STORE_NAME));
    let result: T;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => reject(request.error || new Error('Browser offline storage request failed.'));
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error('Browser offline storage transaction failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('Browser offline storage transaction failed.'));
  }));
}

async function getNativeDatabase() {
  if (!nativeDatabase) {
    nativeDatabase = (async () => {
      let key = await SecureStore.getItemAsync(DATABASE_KEY_NAME);
      if (!key) {
        const bytes = await Crypto.getRandomBytesAsync(32);
        key = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        await SecureStore.setItemAsync(DATABASE_KEY_NAME, key);
      }

      const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await database.execAsync(`
        PRAGMA key = '${key}';
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS offline_responses (
          scope TEXT NOT NULL,
          path TEXT NOT NULL,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (scope, path)
        );
      `);
      return database;
    })().catch(error => {
      nativeDatabase = null;
      throw error;
    });
  }
  return nativeDatabase;
}

export async function readCachedResponse<T>(scope: string, path: string): Promise<T | null> {
  if (Platform.OS === 'web') {
    const entry = await withWebStore<CacheEntry | undefined>('readonly', store => store.get(cacheKey(scope, path)));
    return entry ? JSON.parse(entry.value) as T : null;
  }
  const database = await getNativeDatabase();
  const row = await database.getFirstAsync<{ value: string }>(
    'SELECT value FROM offline_responses WHERE scope = ? AND path = ?',
    scope,
    path,
  );
  return row ? JSON.parse(row.value) as T : null;
}

export async function writeCachedResponse(scope: string, path: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value);
  if (Platform.OS === 'web') {
    const entry: CacheEntry = {
      key: cacheKey(scope, path),
      scope,
      path,
      value: serialized,
      updatedAt: Date.now(),
    };
    await withWebStore<IDBValidKey>('readwrite', store => store.put(entry));
    return;
  }
  const database = await getNativeDatabase();
  await database.runAsync(
    `INSERT INTO offline_responses (scope, path, value, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(scope, path) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    scope,
    path,
    serialized,
    Date.now(),
  );
}

export async function clearCachedResponses(scope: string): Promise<void> {
  if (Platform.OS === 'web') {
    const database = await getWebDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(WEB_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(WEB_STORE_NAME);
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if ((cursor.value as CacheEntry).scope === scope) cursor.delete();
        cursor.continue();
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('Unable to clear browser offline data.'));
      transaction.onabort = () => reject(transaction.error || new Error('Unable to clear browser offline data.'));
    });
    return;
  }
  const database = await getNativeDatabase();
  await database.runAsync('DELETE FROM offline_responses WHERE scope = ?', scope);
}
