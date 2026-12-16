import { API_BASE_URL } from '../config/api';
import type { AuthSession } from '../types/auth';

let pendingRefresh: Promise<AuthSession | null> | null = null;

async function requestRefresh(): Promise<AuthSession | null> {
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

export function refreshSession(): Promise<AuthSession | null> {
    if (pendingRefresh === null) {
        pendingRefresh = requestRefresh().finally(() => {
            pendingRefresh = null;
        });
    }

    return pendingRefresh;
}