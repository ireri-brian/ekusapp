import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { AuthSession } from './types';

const SESSION_KEY = 'ekusa.auth.session.v1';

function isAuthSession(value: unknown): value is AuthSession {
  return (
    typeof value === 'object' &&
    value !== null &&
    'accessToken' in value &&
    'refreshToken' in value &&
    'tokenType' in value &&
    'expiresIn' in value &&
    'membershipStatus' in value &&
    'roles' in value &&
    typeof value.accessToken === 'string' &&
    typeof value.refreshToken === 'string' &&
    value.tokenType === 'Bearer' &&
    typeof value.expiresIn === 'number' &&
    value.expiresIn > 0 &&
    ['PENDING', 'VERIFIED', 'SUSPENDED'].includes(String(value.membershipStatus)) &&
    Array.isArray(value.roles) &&
    value.roles.every(role => typeof role === 'string')
  );
}

function getWebStorage(): Storage {
  if (typeof globalThis.localStorage === 'undefined') {
    throw new Error('Persistent browser storage is unavailable. Please enable storage and try again.');
  }
  return globalThis.localStorage;
}

async function removeStoredSession(): Promise<void> {
  if (Platform.OS === 'web') {
    getWebStorage().removeItem(SESSION_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function readSession(): Promise<AuthSession | null> {
  const stored = Platform.OS === 'web'
    ? getWebStorage().getItem(SESSION_KEY)
    : await SecureStore.getItemAsync(SESSION_KEY);
  if (!stored) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    await removeStoredSession();
    throw new Error('Stored sign-in data was invalid and has been cleared. Please sign in again.');
  }

  if (!isAuthSession(parsed)) {
    await removeStoredSession();
    throw new Error('Stored sign-in data was invalid and has been cleared. Please sign in again.');
  }
  return parsed;
}

export async function writeSession(session: AuthSession): Promise<void> {
  if (Platform.OS === 'web') {
    getWebStorage().setItem(SESSION_KEY, JSON.stringify(session));
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  if (Platform.OS === 'web') {
    getWebStorage().removeItem(SESSION_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
