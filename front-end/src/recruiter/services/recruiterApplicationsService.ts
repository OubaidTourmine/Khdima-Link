import type { AuthenticatedRequest } from '../../services/apiClient';
import type { RecruiterApplication, RecruiterApplicationStatus } from '../types/recruiterApplication';
import type { RecruiterJob } from '../types/recruiterJob';

export const RECRUITER_HIRING_URL = (
  import.meta.env.VITE_HIRING_BASE_URL ?? '/micro-services/hiring'
).replace(/\/+$/, '');

export type RecruiterApplicationDecision = 'SHORTLISTED' | 'INTERVIEW' | 'ACCEPTED' | 'REJECTED';

interface Pagination {
  page: number;
  limit: number;
  total: number;
}

interface ApplicationSummary {
  id: number;
  candidateId: number | null;
  jobId: number;
  status: RecruiterApplicationStatus;
  createdAt: string;
}

interface ApplicationDetailsResponse {
  application: ApplicationSummary & Pick<RecruiterApplication, 'applicationNote' | 'recruiterUserId'>;
  cv: { filename: string; sizeBytes: number } | null;
}

async function requestHiring(request: AuthenticatedRequest, path: string, init?: RequestInit) {
  const response = await request('/api/recruiter' + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.error === 'string' ? body.error : `Hiring request failed (${response.status}).`);
  }
  return response;
}

export async function listApplicationJobs(request: AuthenticatedRequest, signal: AbortSignal) {
  const jobs: RecruiterJob[] = [];
  const limit = 100;
  for (let page = 1; ; page += 1) {
    const response = await requestHiring(request, `/jobs?page=${page}&limit=${limit}`, { signal });
    const data: { jobs: (RecruiterJob & { applicationCount: number })[]; pagination: Pagination } =
      await response.json();

    jobs.push(...data.jobs.map(job => ({ ...job, applicationsCount: job.applicationCount })));
    if (data.jobs.length === 0 || page * limit >= data.pagination.total) return jobs;
  }
}

export async function listJobApplications(
  request: AuthenticatedRequest,
  jobId: number,
  status: Exclude<RecruiterApplicationStatus, 'SUBMITTED'> | 'ALL',
  page: number,
  limit: number,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (status !== 'ALL') query.set('status', status);

  const response = await requestHiring(request, `/jobs/${jobId}/applications?${query}`, { signal });
  const data: { applications: ApplicationSummary[]; pagination: Pagination } = await response.json();

  return {
    applications: data.applications,
    totalApplications: data.pagination.total,
    totalPages: Math.max(1, Math.ceil(data.pagination.total / data.pagination.limit)),
  };
}

export async function loadApplicationDetails(
  request: AuthenticatedRequest,
  jobId: number,
  applicationId: number,
  signal: AbortSignal,
): Promise<RecruiterApplication> {
  const response = await requestHiring(request, `/applications/${applicationId}`, { signal });
  const { application, cv }: ApplicationDetailsResponse = await response.json();
  if (application.jobId !== jobId) throw new Error('Application not found for this job.');

  return {
    ...application,
    cvFilename: cv?.filename ?? null,
    cvSizeBytes: cv?.sizeBytes,
  };
}

type SavedDecision = Pick<RecruiterApplication, 'status' | 'recruiterUserId'>;

export async function updateApplicationStatus(
  request: AuthenticatedRequest,
  applicationId: number,
  status: RecruiterApplicationDecision,
): Promise<SavedDecision> {
  const response = await requestHiring(request, `/applications/${applicationId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  const { application }: { application: SavedDecision } = await response.json();
  return { status: application.status, recruiterUserId: application.recruiterUserId };
}

export async function getApplicationCv(
  request: AuthenticatedRequest,
  applicationId: number,
  download: boolean,
  signal: AbortSignal,
) {
  const response = await requestHiring(request, `/applications/${applicationId}/cv${download ? '/download' : ''}`, { signal });
  const file = await response.blob();
  if (file.type !== 'application/pdf') throw new Error('Hiring did not return a PDF.');
  return file;
}
