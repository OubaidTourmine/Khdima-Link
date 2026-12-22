import { API_BASE_URL } from '../config/api';

export type ApiOptions = RequestInit & { onUploadProgress?: (percent: number) => void };

export type AuthenticatedRequest = (
    path: string,
    options?: ApiOptions,
) => Promise<Response>;

export async function apiFetch(
    path: string,
    accessToken: string,
    options: ApiOptions = {},
    baseUrl: string = API_BASE_URL,
) {
    const headers = new Headers(options.headers);

    headers.set('Authorization', `Bearer ${accessToken}`);

    if (options.onUploadProgress && (options.body instanceof Blob || options.body instanceof FormData)) {
        const xhr = new XMLHttpRequest();
        xhr.open(options.method ?? 'POST', baseUrl + path);
        headers.forEach((value, key) => xhr.setRequestHeader(key, value));
        xhr.withCredentials = options.credentials === 'include';
        xhr.timeout = 120_000;
        const progress = options.onUploadProgress;
        const body = options.body;
        const signal = options.signal;
        signal?.throwIfAborted();
        progress(0);
        return new Promise<Response>((resolve, reject) => {
            const abort = () => xhr.abort();
            xhr.upload.onprogress = event => {
                if (event.lengthComputable && event.total) progress(Math.floor(event.loaded * 100 / event.total));
            };
            xhr.upload.onload = () => progress(100);
            xhr.onload = () => {
                const empty = [204, 205, 304].includes(xhr.status);
                resolve(new Response(empty ? null : xhr.responseText, {
                    status: xhr.status,
                    headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') ?? '' },
                }));
            };
            xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
            xhr.ontimeout = () => reject(new Error('Upload timed out. Please try again.'));
            xhr.onabort = () => reject(signal?.reason ?? new DOMException('Upload cancelled', 'AbortError'));
            xhr.onloadend = () => signal?.removeEventListener('abort', abort);
            signal?.addEventListener('abort', abort);
            xhr.send(body);
        });
    }

    return fetch(`${baseUrl}${path}`, {
        ...options,
        headers,
        signal: options.signal ?? AbortSignal.timeout(10_000),
    });
}
