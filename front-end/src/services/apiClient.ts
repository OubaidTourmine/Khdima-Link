import { API_BASE_URL } from '../config/api';

export type AuthenticatedRequest = (
    path: string,
    options?: RequestInit,
) => Promise<Response>;

export async function apiFetch(
    path: string,
    accessToken: string,
    options: RequestInit = {},
    baseUrl: string = API_BASE_URL,
) {
    const headers = new Headers(options.headers);

    headers.set('Authorization', `Bearer ${accessToken}`);

    return fetch(`${baseUrl}${path}`, {
        ...options,
        headers,
        signal: options.signal ?? AbortSignal.timeout(10_000),
    });
}
