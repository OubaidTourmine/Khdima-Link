import { getJobById } from './jobsService';

import type {
    ApplicationData,
    ApplicationRecord,
    ApplicationStatus,
    HiringCv,
} from '../types/application';

import type { ApiOptions, AuthenticatedRequest } from '../../services/apiClient';

export const HIRING_BASE_URL = (import.meta.env.VITE_HIRING_BASE_URL ?? '/micro-services/hiring').replace(/\/+$/, '');

export class HiringRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function hiringRequest(path: string, request: AuthenticatedRequest, init?: ApiOptions) {
  const response = await request(path, init);

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = typeof body?.error === 'string' ? body.error : 'Request failed (' + response.status + ').';
    throw new HiringRequestError(response.status, message);
  }

  return response;
}

export async function getSavedCvs(request: AuthenticatedRequest, signal: AbortSignal): Promise<HiringCv[]> {
  const response = await hiringRequest('/api/cvs', request, { signal });
  const body: HiringCv[] | { cvs: HiringCv[] } = await response.json();
  const cvs = Array.isArray(body) ? body : body?.cvs;
  if (!Array.isArray(cvs)) throw new Error('Hiring returned an invalid CV list.');
  return cvs;
}

export async function deleteCv(id: number, request: AuthenticatedRequest): Promise<void> {
  await hiringRequest(`/api/cvs/${id}`, request, { method: 'DELETE' });
}

export async function uploadCv(file: File, request: AuthenticatedRequest, onUploadProgress: (percent: number) => void): Promise<HiringCv> {
  const body = new FormData();
  body.append('file', file);
  const response = await hiringRequest('/api/cvs', request, { method: 'POST', body, onUploadProgress });
  return response.json();
}

export async function submitApplication(application: ApplicationData, request: AuthenticatedRequest): Promise<void> {
  await hiringRequest('/api/applications', request, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
  });
}

export async function hasAppliedToJob(
  jobId: number,
  request: AuthenticatedRequest,
  signal: AbortSignal,
): Promise<boolean> {
  const response = await hiringRequest('/api/applications/me', request, { signal });
  const body: { applications?: unknown } = await response.json();
  if (!Array.isArray(body?.applications)) throw new Error('Hiring returned an invalid application list.');
  return body.applications.some((application: { jobId?: unknown }) => application.jobId === jobId);
}

const statusLabels = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW: 'Interview',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
} satisfies Record<string, ApplicationStatus>;

interface HiringApplication {
  id: number;
  jobId: number;
  status: keyof typeof statusLabels;
  createdAt: string;
  updatedAt: string;
}

function localDate(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export async function getMyApplications(
  request: AuthenticatedRequest,
  signal: AbortSignal,
  applicationId?: string,
): Promise<ApplicationRecord[]> {
  const response = await hiringRequest('/api/applications/me', request, { signal });
  const { applications }: { applications: HiringApplication[] } = await response.json();
  if (!Array.isArray(applications)) throw new Error('Hiring returned an invalid application list.');

  const rows = applications.filter(row => applicationId === undefined || String(row.id) === applicationId);
  const records: ApplicationRecord[] = [];
  // Hiring only returns job IDs. Limit concurrent lookups and retain applications for closed jobs.
  for (let i = 0; i < rows.length; i += 6) {
    signal.throwIfAborted();
    const batch = await Promise.all(rows.slice(i, i + 6).map(async (row): Promise<ApplicationRecord> => {
      const status = statusLabels[row.status];
      if (!status) throw new Error('Hiring returned an unknown application status.');
      const job = await getJobById(row.jobId, signal).catch(() => undefined);
      signal.throwIfAborted();
      const submitted = new Date(row.createdAt);
      const submittedAt = localDate(submitted);
      const updatedAt = localDate(new Date(row.updatedAt));
      const statusHistory: ApplicationRecord['statusHistory'] = [
        { status: 'Submitted', date: submittedAt, description: 'Application submitted.' },
      ];
      if (status !== 'Submitted') {
        statusHistory.push({ status, date: updatedAt, description: 'Latest application update.' });
      }
      return {
        id: String(row.id),
        jobId: row.jobId,
        jobTitle: job?.title ?? `Job #${row.jobId}`,
        jobSummary: job?.description,
        company: job?.company ?? 'Company unavailable',
        location: job?.city ?? 'Location unavailable',
        workMode: job?.workMode,
        submittedAt,
        submittedTime: submitted.toTimeString().slice(0, 5),
        updatedAt,
        status,
        statusHistory,
      };
    }));
    records.push(...batch);
  }
  return records;
}
