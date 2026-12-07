import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type BubbleStyle = 'rounded' | 'cloud' | 'sharp' | 'whatsapp' | 'pill' | 'square';
export type ChatTheme = 'ocean' | 'sunset' | 'mint' | 'lavender';
export type ChatWallpaperStyle = 'pastel' | 'doodle' | `wallpaper-${'01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'}` | 'none' | 'photo';

export type ChatColorPalette = {
  canvas: string;
  incoming: string;
  incomingText: string;
  incomingBorder: string;
  incomingMeta: string;
  outgoing: string;
  outgoingText: string;
  outgoingBorder: string;
  outgoingMeta: string;
};

export type ChatAppearance = {
  bubbleStyle: BubbleStyle;
  theme: ChatTheme;
  customPalette: ChatColorPalette | null;
  wallpaperStyle: ChatWallpaperStyle;
  wallpaperUri: string | null;
  wallpaperDim: number;
};

export const DEFAULT_CHAT_APPEARANCE: ChatAppearance = {
  bubbleStyle: 'rounded',
  theme: 'ocean',
  customPalette: null,
  wallpaperStyle: 'wallpaper-15',
  wallpaperUri: null,
  wallpaperDim: 0.45,
};

const WEB_DATABASE_NAME = 'ekusa-chat-appearance';
const WEB_STORE_NAME = 'appearances';
const NATIVE_STORAGE_KEY = 'ekusa.chat.appearance.v1';

type StoredAppearance = {
  key: string;
  appearance: ChatAppearance;
};

let webDatabase: Promise<IDBDatabase> | null = null;

function appearanceKey(userId: string, conversationId: string) {
  return `${userId}:${conversationId}`;
}

function nativeStorageKey(userId: string, conversationId: string) {
  return `${NATIVE_STORAGE_KEY}.${encodeURIComponent(userId)}.${encodeURIComponent(conversationId)}`;
}

const chatColorKeys: (keyof ChatColorPalette)[] = [
  'canvas',
  'incoming',
  'incomingText',
  'incomingBorder',
  'incomingMeta',
  'outgoing',
  'outgoingText',
  'outgoingBorder',
  'outgoingMeta',
];

function isChatColorPalette(value: unknown): value is ChatColorPalette {
  if (typeof value !== 'object' || value === null) return false;
  const palette = value as Partial<ChatColorPalette>;
  return (
    chatColorKeys.every(key => {
      const color = palette[key];
      return typeof color === 'string' && /^#[\da-f]{6}$/i.test(color);
    })
  );
}

function isChatWallpaperStyle(value: unknown): value is ChatWallpaperStyle {
  return value === 'pastel'
    || value === 'doodle'
    || value === 'none'
    || value === 'photo'
    || (typeof value === 'string' && /^wallpaper-(0[1-9]|1[0-5])$/.test(value));
}

function hasLegacyDefaultWallpaper(value: unknown): boolean {
  return typeof value === 'object'
    && value !== null
    && 'wallpaperStyle' in value
    && (value.wallpaperStyle === 'wallpaper-01' || value.wallpaperStyle === 'pastel');
}

function parseChatAppearance(value: unknown): ChatAppearance | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Partial<ChatAppearance>;
  if (
    (candidate.bubbleStyle !== 'rounded' &&
      candidate.bubbleStyle !== 'cloud' &&
      candidate.bubbleStyle !== 'sharp' &&
      candidate.bubbleStyle !== 'whatsapp' &&
      candidate.bubbleStyle !== 'pill' &&
      candidate.bubbleStyle !== 'square') ||
    (candidate.theme !== 'ocean' && candidate.theme !== 'sunset' && candidate.theme !== 'mint' && candidate.theme !== 'lavender') ||
    (candidate.wallpaperUri !== null && typeof candidate.wallpaperUri !== 'string') ||
    (candidate.wallpaperDim !== undefined && (typeof candidate.wallpaperDim !== 'number' || !Number.isFinite(candidate.wallpaperDim) || candidate.wallpaperDim < 0 || candidate.wallpaperDim > 0.6)) ||
    (candidate.customPalette !== undefined && candidate.customPalette !== null && !isChatColorPalette(candidate.customPalette))
  ) return null;

  const savedWallpaperStyle = candidate.wallpaperStyle ?? (candidate.wallpaperUri ? 'photo' : 'none');
  if (!isChatWallpaperStyle(savedWallpaperStyle)) return null;
  const wallpaperStyle = savedWallpaperStyle === 'wallpaper-01' || savedWallpaperStyle === 'pastel'
    ? 'wallpaper-15'
    : savedWallpaperStyle;
  if (wallpaperStyle === 'photo' && !candidate.wallpaperUri) return null;

  return {
    bubbleStyle: candidate.bubbleStyle,
    theme: candidate.theme,
    customPalette: candidate.customPalette ?? null,
    wallpaperStyle,
    wallpaperUri: candidate.wallpaperUri,
    wallpaperDim: candidate.wallpaperDim ?? 0.45,
  };
}

function getWebDatabase() {
  if (!globalThis.indexedDB) {
    return Promise.reject(new Error('Persistent chat appearance storage is unavailable in this browser.'));
  }
  if (webDatabase) return webDatabase;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(WEB_DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(WEB_STORE_NAME, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open chat appearance storage.'));
  }).catch(error => {
    webDatabase = null;
    throw error;
  });
  webDatabase = pending;
  return pending;
}

async function readWebAppearance(key: string): Promise<ChatAppearance | null> {
  const database = await getWebDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(WEB_STORE_NAME, 'readonly');
    const request = transaction.objectStore(WEB_STORE_NAME).get(key);
    request.onsuccess = () => {
      const record = request.result as StoredAppearance | undefined;
      if (!record) {
        resolve(null);
      } else {
        const appearance = parseChatAppearance(record.appearance);
        if (!appearance) {
          reject(new Error('Saved chat appearance settings are invalid.'));
        } else if (hasLegacyDefaultWallpaper(record.appearance)) {
          void writeWebAppearance(key, appearance).then(() => resolve(appearance)).catch(reject);
        } else {
          resolve(appearance);
        }
      }
    };
    request.onerror = () => reject(request.error || new Error('Unable to read chat appearance settings.'));
  });
}

async function writeWebAppearance(key: string, appearance: ChatAppearance): Promise<void> {
  const database = await getWebDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(WEB_STORE_NAME, 'readwrite');
    transaction.objectStore(WEB_STORE_NAME).put({ key, appearance } satisfies StoredAppearance);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Unable to save chat appearance settings.'));
    transaction.onabort = () => reject(transaction.error || new Error('Unable to save chat appearance settings.'));
  });
}

export async function readChatAppearance(userId: string, conversationId: string): Promise<ChatAppearance> {
  const key = appearanceKey(userId, conversationId);
  if (Platform.OS === 'web') {
    return (await readWebAppearance(key)) || DEFAULT_CHAT_APPEARANCE;
  }

  const stored = await SecureStore.getItemAsync(nativeStorageKey(userId, conversationId));
  if (!stored) return DEFAULT_CHAT_APPEARANCE;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error('Saved chat appearance settings are invalid.');
  }
  const appearance = parseChatAppearance(parsed);
  if (!appearance) throw new Error('Saved chat appearance settings are invalid.');
  if (hasLegacyDefaultWallpaper(parsed)) {
    await SecureStore.setItemAsync(nativeStorageKey(userId, conversationId), JSON.stringify(appearance));
  }
  return appearance;
}

export async function writeChatAppearance(
  userId: string,
  conversationId: string,
  appearance: ChatAppearance,
): Promise<void> {
  const key = appearanceKey(userId, conversationId);
  if (Platform.OS === 'web') {
    await writeWebAppearance(key, appearance);
    return;
  }
  await SecureStore.setItemAsync(nativeStorageKey(userId, conversationId), JSON.stringify(appearance));
}

export async function saveWallpaper(
  userId: string,
  conversationId: string,
  asset: ImagePicker.ImagePickerAsset,
): Promise<string> {
  if (Platform.OS === 'web') {
    if (!asset.base64) throw new Error('The selected image could not be saved in this browser.');
    const mimeType = asset.mimeType || 'image/jpeg';
    return `data:${mimeType};base64,${asset.base64}`;
  }

  const extension = asset.mimeType?.split('/')[1]?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeConversationId = conversationId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const directory = new Directory(Paths.document, 'chat-wallpapers');
  directory.create({ idempotent: true, intermediates: true });
  const destination = new File(directory, `${safeUserId}-${safeConversationId}-${Date.now()}.${extension}`);
  try {
    await new File(asset.uri).copy(destination);
  } catch (issue) {
    try {
      if (destination.exists) destination.delete();
    } catch (cleanupIssue) {
      const message = issue instanceof Error ? issue.message : 'Unable to save the selected wallpaper.';
      const cleanupMessage = cleanupIssue instanceof Error ? cleanupIssue.message : 'Unable to remove the partial wallpaper file.';
      throw new Error(`${message} ${cleanupMessage}`);
    }
    throw issue;
  }
  return destination.uri;
}

export function deleteSavedWallpaper(uri: string | null) {
  if (!uri || Platform.OS === 'web') return;
  const directory = new Directory(Paths.document, 'chat-wallpapers');
  if (uri.startsWith(`${directory.uri}/`)) {
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}
