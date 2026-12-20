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

export async function logout() {
    return fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(10_000),
    });
}

export async function getCurrentUser(accessToken: string) {
    return apiFetch('/auth/me', accessToken);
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
