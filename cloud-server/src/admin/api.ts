import { createTRPCReact } from '@trpc/react-query';
import type { AppRouter } from '../trpc/router';

export const trpc = createTRPCReact<AppRouter>();

export function getToken(): string | null {
    return localStorage.getItem('adminToken');
}

export function setToken(token: string) {
    localStorage.setItem('adminToken', token);
}

export function clearToken() {
    localStorage.removeItem('adminToken');
}

export const LOGIN_URL = '/admin/oidc/login';

// A stored token that has not expired (JWT exp, with a minute to spare).
// The server still checks the signature on every request.
export function hasValidToken(): boolean {
    const token = getToken();
    if (!token) return false;
    try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
        return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() + 60_000;
    } catch (err) {
        console.error('[auth] unreadable admin token', err);
        return false;
    }
}

// Straight to Authelia; it sends the browser back with a fresh token.
export function goToLogin() {
    clearToken();
    window.location.replace(LOGIN_URL);
}
