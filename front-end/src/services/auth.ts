import { API_BASE_URL } from "../config/api";
import type { RegisterData } from '../types/auth';
import { apiFetch } from './apiClient';

export async function login(email: string, password: string, rememberMe: boolean) {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ email, password, rememberMe }),
    });

    return response;
}

export async function register(data: RegisterData) {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify(data),
    });

    return response;
}

export async function deleteAccount(accessToken: string) {
    // Use the session that confirmed deletion. A refresh cannot renew the sign-in timestamp.
    const response = await apiFetch('/auth/me', accessToken, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
    });

    if (response.status === 204) return;
    if (response.status === 401 || response.status === 403) {
        throw new Error('Sign out, then sign in again and delete your account within five minutes.');
    }
    if (response.status === 503) {
        throw new Error('Deletion may still be processing. Check your account again in a few minutes.');
    }
    if (response.status === 409) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.error === 'string' ? body.error : 'Your account changed. Sign in again before retrying.');
    }
    throw new Error('Could not delete your account. Please try again later.');
}

export async function logout() {
    return fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
    });
}

export async function googleLogin(
    googleCode: string,
    role?: 'CANDIDATE' | 'RECRUITER',
) {
    return fetch(`${API_BASE_URL}/auth/google`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify(role ? { googleCode, role } : { googleCode }),
    });
}
