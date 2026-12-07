import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const THEME_PREFERENCE_KEY = 'ekusa.settings.theme.v1';

function getWebStorage(): Storage {
  if (typeof globalThis.localStorage === 'undefined') {
    throw new Error('Persistent browser storage is unavailable. Please enable storage and try again.');
  }
  return globalThis.localStorage;
}

export async function readThemePreference(): Promise<'light' | 'dark'> {
  const stored = Platform.OS === 'web'
    ? getWebStorage().getItem(THEME_PREFERENCE_KEY)
    : await SecureStore.getItemAsync(THEME_PREFERENCE_KEY);
  return stored === 'dark' ? 'dark' : 'light';
}

export async function writeThemePreference(theme: 'light' | 'dark'): Promise<void> {
  if (Platform.OS === 'web') {
    getWebStorage().setItem(THEME_PREFERENCE_KEY, theme);
    return;
  }
  await SecureStore.setItemAsync(THEME_PREFERENCE_KEY, theme);
}
