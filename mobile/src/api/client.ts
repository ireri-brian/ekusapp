import { clearSession, readSession, writeSession } from '../auth/tokenStore';
import type { AuthSession, RegisterInput } from '../auth/types';
import { clearCachedResponses, readCachedResponse, writeCachedResponse } from '../offline/cache';

const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api/v1').replace(/\/+$/, '');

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
  private readonly sessionListeners = new Set<(session: AuthSession | null) => void>();
  private readonly connectivityListeners = new Set<(offline: boolean) => void>();
  private offline = false;

  get currentSession() {
    return this.session;
  }

  get isOffline() {
    return this.offline;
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
      if (error instanceof ApiError && error.status === 0) return this.session;
      throw error;
    }
  }

  async register(input: RegisterInput): Promise<{ message: string }> {
    return this.request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }, { authenticated: false, retryUnauthorized: false });
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const session = await this.request<AuthSession>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }, { authenticated: false, retryUnauthorized: false });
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
        await clearSession();
      }
    }
  }

  async getProfile<T>(): Promise<T> {
    return this.request<T>('/profiles/me');
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
    options: { authenticated?: boolean; retryUnauthorized?: boolean } = {},
  ): Promise<T> {
    const authenticated = options.authenticated ?? true;
    const retryUnauthorized = options.retryUnauthorized ?? true;
    const cacheable =
      (init.method || 'GET').toUpperCase() === 'GET' &&
      authenticated &&
      this.isOfflineContentPath(path);
    let response: Response;
    try {
      response = await this.fetch(path, init, authenticated);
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
        const retry = await this.fetch(path, init, true);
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

  private isOfflineContentPath(path: string) {
    return /^\/(?:profiles\/me|home|announcements|events(?:\?.*)?|forum\/posts(?:\?.*)?|forum\/posts\/[^/]+\/comments|conversations|conversations\/[^/]+\/messages)$/.test(path);
  }

  private async fetch(path: string, init: RequestInit, authenticated: boolean): Promise<Response> {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (authenticated && this.session?.accessToken) {
      headers.set('Authorization', `Bearer ${this.session.accessToken}`);
    }
    try {
      const response = await fetch(`${apiBase}${path}`, { ...init, headers });
      this.setOffline(false);
      return response;
    } catch {
      this.setOffline(true);
      throw new ApiError('Could not reach EKUSA. Check your connection and try again.', 0);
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
          await clearSession();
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
    for (const listener of this.sessionListeners) listener(session);
  }

  private setOffline(offline: boolean) {
    if (this.offline === offline) return;
    this.offline = offline;
    for (const listener of this.connectivityListeners) listener(offline);
  }
}

export const api = new ApiClient();
