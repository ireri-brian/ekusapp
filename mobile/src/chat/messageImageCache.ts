import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const WEB_DATABASE_NAME = 'ekusa-message-image-cache';
const WEB_STORE_NAME = 'images';

type CachedImage = {
  key: string;
  blob: Blob;
};

let webDatabase: Promise<IDBDatabase> | null = null;

function cacheKey(userId: string, attachmentId: string) {
  return `${userId}:${attachmentId}`;
}

function safePathSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getWebDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('Persistent image storage is unavailable in this browser.'));
  }
  if (!webDatabase) {
    webDatabase = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(WEB_DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(WEB_STORE_NAME, { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Unable to open the message image cache.'));
    }).catch(error => {
      webDatabase = null;
      throw error;
    });
  }
  const database = webDatabase;
  if (!database) return Promise.reject(new Error('Unable to open the message image cache.'));
  return database;
}

function withWebStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return getWebDatabase().then(database => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(WEB_STORE_NAME, mode);
    const request = operation(transaction.objectStore(WEB_STORE_NAME));
    let result: T;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => reject(request.error || new Error('Message image cache request failed.'));
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error('Message image cache transaction failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('Message image cache transaction failed.'));
  }));
}

function messageImageFile(userId: string, attachmentId: string, mimeType: string) {
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const directory = new Directory(
    new Directory(Paths.cache, 'message-images'),
    safePathSegment(userId),
  );
  directory.create({ idempotent: true, intermediates: true });
  return new File(directory, `${safePathSegment(attachmentId)}.${extension}`);
}

function objectUrl(blob: Blob) {
  const uri = URL.createObjectURL(blob);
  return { uri, dispose: () => URL.revokeObjectURL(uri) };
}

export async function readCachedMessageImage(
  userId: string,
  attachmentId: string,
): Promise<{ uri: string; dispose?: () => void } | null> {
  if (Platform.OS === 'web') {
    const cached = await withWebStore<CachedImage | undefined>(
      'readonly',
      store => store.get(cacheKey(userId, attachmentId)),
    );
    return cached?.blob ? objectUrl(cached.blob) : null;
  }
  const directory = new Directory(Paths.cache, 'message-images', safePathSegment(userId));
  if (!directory.exists) return null;
  const id = safePathSegment(attachmentId);
  for (const extension of ['jpg', 'png', 'webp']) {
    const file = new File(directory, `${id}.${extension}`);
    if (file.exists) return { uri: file.uri };
  }
  return null;
}

export async function cacheMessageImage(
  userId: string,
  attachmentId: string,
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ uri: string; dispose?: () => void }> {
  if (Platform.OS === 'web') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: mimeType });
    await withWebStore<IDBValidKey>('readwrite', store => store.put({
      key: cacheKey(userId, attachmentId),
      blob,
    } satisfies CachedImage));
    return objectUrl(blob);
  }

  const file = messageImageFile(userId, attachmentId, mimeType);
  await file.write(bytes);
  return { uri: file.uri };
}

export async function clearCachedMessageImages(): Promise<void> {
  if (Platform.OS === 'web') {
    await withWebStore<undefined>('readwrite', store => store.clear());
    return;
  }
  const directory = new Directory(Paths.cache, 'message-images');
  if (directory.exists) directory.delete();
}
