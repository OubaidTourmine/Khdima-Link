import type { ApplicationData, SavedCv } from '../types/application';

const hiringBaseUrl = (import.meta.env.VITE_HIRING_BASE_URL ?? '').replace(/\/+$/, '');

export class HiringRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function hiringRequest(path: string, accessToken: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', 'Bearer ' + accessToken);
  const response = await fetch(hiringBaseUrl + path, { ...init, headers });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = typeof body?.error === 'string' ? body.error : 'Request failed (' + response.status + ').';
    throw new HiringRequestError(response.status, message);
  }

  return response;
}

export async function getSavedCvs(accessToken: string, signal: AbortSignal): Promise<SavedCv[]> {
  const response = await hiringRequest('/api/cvs', accessToken, { signal });
  const body: SavedCv[] | { cvs: SavedCv[] } = await response.json();
  const cvs = Array.isArray(body) ? body : body?.cvs;
  if (!Array.isArray(cvs)) throw new Error('Hiring returned an invalid CV list.');
  return cvs;
}

export async function uploadCv(file: File, accessToken: string): Promise<SavedCv> {
  const body = new FormData();
  body.append('file', file);
  const response = await hiringRequest('/api/cvs', accessToken, { method: 'POST', body });
  return response.json();
}

export async function submitApplication(application: ApplicationData, accessToken: string): Promise<void> {
  await hiringRequest('/api/applications', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
  });
}
