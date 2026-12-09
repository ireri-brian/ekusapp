import { Platform } from 'react-native';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { clearSession, readSession, writeSession } from '../auth/tokenStore';
import type { AuthSession, RegisterInput } from '../auth/types';
import { clearCachedResponses, readCachedResponse, writeCachedResponse } from '../offline/cache';
import { clearCachedMessageImages } from '../chat/messageImageCache';

const browserLocation = typeof window === 'undefined' || typeof window.location === 'undefined'
  ? null
  : window.location;
const browserHost = browserLocation?.hostname ?? null;
const browserProtocol = browserLocation?.protocol ?? 'http:';
const codespacesHost = browserHost?.match(/^(.*)-\d+(\..+)$/);
const defaultApiBase = __DEV__
  ? browserLocation
    ? '/api/v1'
    : Platform.OS === 'android'
      ? 'http://10.0.2.2:3002/api/v1'
      : 'http://127.0.0.1:3002/api/v1'
  : 'https://kapi.dekutsochoiceawards.site/api/v1';
const configuredApiBase = (process.env.EXPO_PUBLIC_API_URL || defaultApiBase).replace(/\/+$/, '');
const apiBase = !configuredApiBase.startsWith('/')
  ? configuredApiBase
  : codespacesHost
    ? `${browserProtocol}//${codespacesHost[1]}-3002${codespacesHost[2]}${configuredApiBase}`
    : browserHost
      ? `${browserProtocol}//${browserHost}:3002${configuredApiBase}`
      : configuredApiBase;

export function resolveApiAssetUrl(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    return new URL(uri, `${apiBase}/`).toString();
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

class ApiClient {
  private session: AuthSession | null = null;
  private refreshInFlight: Promise<AuthSession | null> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly sessionListeners = new Set<(session: AuthSession | null) => void>();
  private readonly connectivityListeners = new Set<(offline: boolean) => void>();
  private offline = false;

  get currentSession() {
    return this.session;
  }

  get isOffline() {
    return this.offline;
  }

  createMessagingSocket(): Socket {
    const token = this.session?.accessToken;
    if (!token) throw new Error('Sign in to connect to live messaging.');
    let socketOrigin: string;
    try {
      socketOrigin = new URL(apiBase).origin;
    } catch {
      throw new Error('A valid absolute API URL is required for live messaging.');
    }
    return io(socketOrigin, { auth: { token }, autoConnect: false, withCredentials: true });
  }

  reportConnectivity(offline: boolean) {
    this.setOffline(offline);
  }

  subscribeToConnectivity(listener: (offline: boolean) => void) {
    this.connectivityListeners.add(listener);
    return () => {
      this.connectivityListeners.delete(listener);
    };
  }

  subscribeToSession(listener: (session: AuthSession | null) => void) {
    this.sessionListeners.add(listener);
    return () => {
      this.sessionListeners.delete(listener);
    };
  }

  async restoreSession(): Promise<AuthSession | null> {
    this.session = await readSession();
    if (!this.session) return null;
    try {
      return await this.refreshSession();
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        this.scheduleSessionRefresh(this.session, 60_000);
        return this.session;
      }
      throw error;
    }
  }

  async register(input: RegisterInput): Promise<{ message: string }> {
    return this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }, { authenticated: false, retryUnauthorized: false });
  }

  async login(username: string, password: string): Promise<AuthSession> {
    const session = await this.request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }, { authenticated: false, retryUnauthorized: false });
    if (!session?.accessToken || !session?.refreshToken) {
      throw new ApiError('Unexpected response from EKUSA server. Check your API URL configuration.', 0);
    }
    await this.setSession(session);
    return session;
  }

  async logout(): Promise<void> {
    const hadSession = Boolean(this.session);
    const cacheScope = this.cacheScope();
    try {
      if (hadSession) {
        await this.request('/auth/logout', { method: 'POST' });
      }
    } finally {
      this.updateSession(null);
      this.refreshInFlight = null;
      try {
        if (cacheScope) await clearCachedResponses(cacheScope);
      } finally {
        try {
          await clearCachedMessageImages();
        } finally {
          await clearSession();
        }
      }
    }
  }

  async getProfile<T>(): Promise<T> {
    return this.request<T>('/profiles/me');
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
    options: { authenticated?: boolean; retryUnauthorized?: boolean; timeoutMs?: number } = {},
  ): Promise<T> {
    const authenticated = options.authenticated ?? true;
    const retryUnauthorized = options.retryUnauthorized ?? true;
    const cacheable =
      (init.method || 'GET').toUpperCase() === 'GET' &&
      authenticated;
    let response: Response;
    try {
      response = await this.fetch(path, init, authenticated, options.timeoutMs);
    } catch (error) {
      const scope = cacheable ? this.cacheScope() : null;
      if (scope && error instanceof ApiError && error.status === 0) {
        const cached = await readCachedResponse<T>(scope, path);
        if (cached !== null) return cached;
      }
      throw error;
    }
    if (response.status === 401 && authenticated && retryUnauthorized && this.session) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        const retry = await this.fetch(path, init, true, options.timeoutMs);
        const result = await this.parseResponse<T>(retry);
        if (cacheable) await this.persistResponse(path, result);
        return result;
      }
      this.updateSession(null);
    }
    const result = await this.parseResponse<T>(response);
    if (cacheable) await this.persistResponse(path, result);
    return result;
  }

  async downloadAsset(path: string): Promise<{
    bytes: Uint8Array;
    contentType: string;
    viewOnceConsumed: boolean;
  }> {
    let response = await this.fetch(path, {}, true, 30_000);
    if (response.status === 401 && this.session) {
      const refreshed = await this.refreshSession();
      if (refreshed) response = await this.fetch(path, {}, true, 30_000);
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { message?: string | string[] } | null;
      const message = Array.isArray(payload?.message)
        ? payload.message.join(', ')
        : payload?.message || `Request failed (${response.status}).`;
      throw new ApiError(message, response.status);
    }
    return {
      bytes: new Uint8Array(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      viewOnceConsumed: response.headers.get('x-view-once-consumed') === 'true',
    };
  }

  async persistResponse<T>(path: string, value: T): Promise<void> {
    const scope = this.cacheScope();
    if (!scope) return;
    try {
      await writeCachedResponse(scope, path, value);
    } catch (error) {
      console.error('Unable to persist offline response:', error);
    }
  }

  private cacheScope() {
    return this.session?.refreshToken.split('.')[0] || null;
  }

  private async fetch(path: string, init: RequestInit, authenticated: boolean, timeoutMs = 15_000): Promise<Response> {
    const headers = new Headers(init.headers);
    const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (init.body && !headers.has('Content-Type') && !isFormData) {
      headers.set('Content-Type', 'application/json');
    }
    if (authenticated && this.session?.accessToken) {
      headers.set('Authorization', `Bearer ${this.session.accessToken}`);
    }
    const controller = typeof AbortController === 'undefined' ? null : new AbortController();
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    if (controller && init.signal) {
      if (init.signal.aborted) {
        controller.abort();
      } else {
        init.signal.addEventListener('abort', () => controller.abort(), { once: true });
      }
    }
    try {
      const response = await fetch(`${apiBase}${path}`, {
        ...init,
        headers,
        signal: controller ? controller.signal : init.signal,
        credentials: typeof window === 'undefined' ? init.credentials : 'include',
      });
      this.setOffline(false);
      return response;
    } catch (error) {
      this.setOffline(true);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError('Request timed out. Check your connection and make sure the EKUSA server is running.', 0);
      }
      throw new ApiError('Could not reach EKUSA. Check your connection and try again.', 0);
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  }

  private async parseResponse<T>(response: Response): Promise<T> {
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const body = payload as { message?: string | string[] } | null;
      const message = Array.isArray(body?.message)
        ? body.message.join(', ')
        : body?.message || `Request failed (${response.status}).`;
      throw new ApiError(message, response.status);
    }
    if (response.status !== 204 && payload === null) {
      throw new ApiError('Received an invalid response from the EKUSA server. Check your API URL configuration.', response.status);
    }
    return payload as T;
  }

  private async refreshSession(): Promise<AuthSession | null> {
    if (this.refreshInFlight) return this.refreshInFlight;
    this.refreshInFlight = this.performRefresh();
    try {
      return await this.refreshInFlight;
    } finally {
      this.refreshInFlight = null;
    }
  }

  private async performRefresh(): Promise<AuthSession | null> {
    const session = this.session ?? await readSession();
    if (!session?.refreshToken) {
      this.session = null;
      return null;
    }

    try {
      const refreshed = await this.request<AuthSession>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      }, { authenticated: false, retryUnauthorized: false });
      await this.setSession(refreshed);
      return refreshed;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        const scope = session.refreshToken.split('.')[0];
        this.updateSession(null);
        try {
          if (scope) await clearCachedResponses(scope);
        } finally {
          try {
            await clearCachedMessageImages();
          } finally {
            await clearSession();
          }
        }
        return null;
      }
      throw error;
    }
  }

  private async setSession(session: AuthSession): Promise<void> {
    try {
      await writeSession(session);
    } catch {
      throw new Error('Could not securely save your sign-in. Please try again.');
    }
    this.updateSession(session);
  }

  private updateSession(session: AuthSession | null): void {
    this.session = session;
    this.scheduleSessionRefresh(session);
    for (const listener of this.sessionListeners) listener(session);
  }

  private scheduleSessionRefresh(session: AuthSession | null, delayMs?: number): void {
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    if (!session) return;

    const delay = delayMs ?? Math.max(1000, (session.expiresIn - 60) * 1000);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshSession().catch((error: unknown) => {
        console.error('Unable to refresh the EKUSA session; it will retry shortly:', error);
        if (this.session) this.scheduleSessionRefresh(this.session, 60_000);
      });
    }, delay);
  }

  private setOffline(offline: boolean) {
    if (this.offline === offline) return;
    this.offline = offline;
    for (const listener of this.connectivityListeners) listener(offline);
  }
}

export const api = new ApiClient();
