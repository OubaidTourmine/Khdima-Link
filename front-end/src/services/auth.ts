import { API_BASE_URL } from "../config/api";
import type { AuthSession, RegisterData } from '../types/auth';

export async function login(email: string, password: string) {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ email, password }),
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

export async function logout() {
    return fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
    });
}

export async function refreshSession(): Promise<AuthSession | null> {
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
    });

    if (response.status === 401) {
        return null;
    }

    if (!response.ok) {
        throw new Error('Could not restore your session.');
    }

    const session: AuthSession = await response.json();

    return session;
}
