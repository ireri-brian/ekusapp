import { clearSession, readSession, writeSession } from '../auth/tokenStore';
import type { AuthSession, RegisterInput } from '../auth/types';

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

  get currentSession() {
    return this.session;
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
    return this.refreshSession();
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
    try {
      if (hadSession) {
        await this.request('/auth/logout', { method: 'POST' });
      }
    } finally {
      this.updateSession(null);
      this.refreshInFlight = null;
      await clearSession();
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
    const response = await this.fetch(path, init, authenticated);
    if (response.status === 401 && authenticated && retryUnauthorized && this.session) {
      const refreshed = await this.refreshSession();
      if (refreshed) {
        const retry = await this.fetch(path, init, true);
        return this.parseResponse<T>(retry);
      }
      this.updateSession(null);
    }
    return this.parseResponse<T>(response);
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
      return await fetch(`${apiBase}${path}`, { ...init, headers });
    } catch {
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
        this.updateSession(null);
        await clearSession();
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
}

export const api = new ApiClient();
