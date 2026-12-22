import type { AuthenticatedRequest } from '../../services/apiClient';
import type {
  CreateRecruiterJobInput, RecruiterJobDetails, RecruiterJobFilter, RecruiterJobsPage, UpdateRecruiterJobInput,
} from '../types/recruiterJob';

export const JOBS_BASE_URL = (import.meta.env.VITE_JOBS_API_BASE_URL ?? '').replace(/\/+$/, '');
const path = '/api/company-jobs/recruiter/jobs';

async function jobsRequest(request: AuthenticatedRequest, suffix: string, init?: RequestInit) {
  const response = await request(path + suffix, init);
  if (response.ok) return response;

  if (response.status === 403) {
    throw new Error('You need a recruiter account linked to a company to manage jobs.');
  }
  const body = await response.json().catch(() => null);
  throw new Error(typeof body?.error === 'string' ? body.error : `Job request failed (${response.status}).`);
}

export async function getRecruiterJobsPage(
  request: AuthenticatedRequest,
  { page, limit, search, status, sort, order }: {
    page: number; limit: number; search: string; status: RecruiterJobFilter;
    sort: 'updatedAt' | 'createdAt' | 'title' | 'id'; order: 'asc' | 'desc';
  },
  signal?: AbortSignal,
): Promise<RecruiterJobsPage> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit), sort, order });
  if (search.trim()) params.set('q', search.trim());
  if (status !== 'ALL') params.set('status', status);
  const response = await jobsRequest(request, '?' + params, { signal });
  const { data, meta } = await response.json();
  if (!Array.isArray(data) || !Number.isInteger(meta?.totalPages)) {
    throw new Error('The jobs service returned an invalid job list.');
  }
  return { ...meta, jobs: data };
}

export async function getRecruiterJob(request: AuthenticatedRequest, id: number): Promise<RecruiterJobDetails> {
  const response = await jobsRequest(request, '/' + id);
  return response.json();
}

function jsonRequest(method: 'POST' | 'PATCH', input: UpdateRecruiterJobInput) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) };
}

export async function createRecruiterJob(request: AuthenticatedRequest, input: CreateRecruiterJobInput) {
  await jobsRequest(request, '', jsonRequest('POST', input));
}

export async function updateRecruiterJob(request: AuthenticatedRequest, id: number, input: UpdateRecruiterJobInput) {
  await jobsRequest(request, '/' + id, jsonRequest('PATCH', input));
}

export type JobAction = 'publish' | 'close' | 'reopen' | 'delete';

export async function runJobAction(request: AuthenticatedRequest, id: number, action: JobAction) {
  if (action === 'delete') {
    await jobsRequest(request, '/' + id, { method: 'DELETE' });
  } else {
    await jobsRequest(request, `/${id}/${action}`, { method: 'POST' });
  }
}
