import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { AuthSession } from './types';

const SESSION_KEY = 'ekusa.auth.session.v1';
let webSession: AuthSession | null = null;

export async function readSession(): Promise<AuthSession | null> {
  if (Platform.OS === 'web') return webSession;
  const stored = await SecureStore.getItemAsync(SESSION_KEY);
  if (!stored) return null;

  try {
    const parsed: unknown = JSON.parse(stored);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'accessToken' in parsed &&
      'refreshToken' in parsed &&
      typeof parsed.accessToken === 'string' &&
      typeof parsed.refreshToken === 'string'
    ) {
      return parsed as AuthSession;
    }
  } catch {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    throw new Error('Stored sign-in data was invalid and has been cleared. Please sign in again.');
  }

  await SecureStore.deleteItemAsync(SESSION_KEY);
  throw new Error('Stored sign-in data was invalid and has been cleared. Please sign in again.');
}

export async function writeSession(session: AuthSession): Promise<void> {
  if (Platform.OS === 'web') {
    webSession = session;
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  if (Platform.OS === 'web') {
    webSession = null;
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
