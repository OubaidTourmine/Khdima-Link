import type { AuthenticatedRequest } from '../../services/apiClient';
import type { InterviewStatus } from '../../types/interview';
import { RECRUITER_HIRING_URL } from './recruiterApplicationsService';

export { RECRUITER_HIRING_URL };

export type SupportedInterviewTimezone = 'GMT' | 'CET' | 'EST' | 'CST' | 'PST';
export type AllowedInterviewDuration = 30 | 45 | 60;
export type ApiInterviewFormat = 'VIDEO' | 'IN_PERSON';
export type ApiInterviewStatus = 'SCHEDULED' | 'COMPLETED';

export type RecruiterInterviewPageState =
  | 'NOT_SCHEDULED'
  | 'SCHEDULED'
  | 'COMPLETED_PENDING_DECISION'
  | 'ACCEPTED'
  | 'REJECTED';

export interface LocalInterviewTime {
  date: string;
  startTime: string;
  endTime: string;
}

export interface ApiInterviewDetail {
  id: number;
  applicationId: number;
  status: ApiInterviewStatus;
  jobTitle: string;
  companyName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  timezone: SupportedInterviewTimezone;
  local: LocalInterviewTime;
  format: ApiInterviewFormat;
  typeLabel: string;
  meetingUrl: string | null;
  location: string | null;
}

export interface RecruiterInterviewListItem {
  id: number;
  applicationId: number;
  status: ApiInterviewStatus;
  candidateName: string;
  jobTitle: string;
  companyName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  timezone: SupportedInterviewTimezone;
  local: LocalInterviewTime;
  format: ApiInterviewFormat;
  typeLabel: string;
}

export interface RecruiterInterviewListResponse {
  counts: {
    upcoming: number;
    completed: number;
  };
  items: RecruiterInterviewListItem[];
}

export interface RecruiterApplicationInterviewDetail {
  application: {
    id: number;
    jobId?: number;
    status: string;
    candidateName: string;
    candidateAvatarUrl: string | null;
    jobTitle: string;
    companyName: string;
  };
  interview: ApiInterviewDetail | null;
  state: RecruiterInterviewPageState;
}

export interface ScheduleInterviewInput {
  applicationId: number;
  date: string;
  time: string;
  timezone: SupportedInterviewTimezone;
  durationMinutes: AllowedInterviewDuration;
  format: ApiInterviewFormat;
  meetingUrl?: string;
  location?: string;
}

export type UpdateInterviewInput = Omit<ScheduleInterviewInput, 'applicationId'>;

async function requestInterviews(
  request: AuthenticatedRequest,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const response = await request('/api/interviews' + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.error === 'string'
        ? body.error
        : `Interview request failed (${response.status}).`,
    );
  }
  return response;
}

export async function listRecruiterInterviews(
  request: AuthenticatedRequest,
  tab: InterviewStatus,
  signal?: AbortSignal,
): Promise<RecruiterInterviewListResponse> {
  const query = new URLSearchParams({ status: tab });
  const response = await requestInterviews(request, `?${query.toString()}`, { signal });
  return response.json();
}

export async function getRecruiterApplicationInterview(
  request: AuthenticatedRequest,
  applicationId: number,
  signal?: AbortSignal,
): Promise<RecruiterApplicationInterviewDetail> {
  const response = await requestInterviews(request, `/application/${applicationId}`, { signal });
  return response.json();
}

export async function getRecruiterInterviewById(
  request: AuthenticatedRequest,
  interviewId: number,
  signal?: AbortSignal,
): Promise<RecruiterApplicationInterviewDetail> {
  const response = await requestInterviews(request, `/${interviewId}`, { signal });
  return response.json();
}

export async function scheduleRecruiterInterview(
  request: AuthenticatedRequest,
  input: ScheduleInterviewInput,
): Promise<ApiInterviewDetail> {
  const payload = input.format === 'VIDEO'
    ? {
        applicationId: input.applicationId,
        date: input.date,
        time: input.time,
        timezone: input.timezone,
        durationMinutes: input.durationMinutes,
        format: input.format,
        meetingUrl: input.meetingUrl,
      }
    : {
        applicationId: input.applicationId,
        date: input.date,
        time: input.time,
        timezone: input.timezone,
        durationMinutes: input.durationMinutes,
        format: input.format,
        location: input.location,
      };

  const response = await requestInterviews(request, '', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return response.json();
}

export async function updateRecruiterInterview(
  request: AuthenticatedRequest,
  interviewId: number,
  input: UpdateInterviewInput,
): Promise<ApiInterviewDetail> {
  const payload = input.format === 'VIDEO'
    ? {
        date: input.date,
        time: input.time,
        timezone: input.timezone,
        durationMinutes: input.durationMinutes,
        format: input.format,
        meetingUrl: input.meetingUrl,
      }
    : {
        date: input.date,
        time: input.time,
        timezone: input.timezone,
        durationMinutes: input.durationMinutes,
        format: input.format,
        location: input.location,
      };

  const response = await requestInterviews(request, `/${interviewId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return response.json();
}

export async function completeRecruiterInterview(
  request: AuthenticatedRequest,
  interviewId: number,
): Promise<ApiInterviewDetail> {
  const response = await requestInterviews(request, `/${interviewId}/complete`, {
    method: 'POST',
  });
  return response.json();
}

export async function decideRecruiterInterview(
  request: AuthenticatedRequest,
  interviewId: number,
  decision: 'ACCEPTED' | 'REJECTED',
): Promise<RecruiterApplicationInterviewDetail> {
  const response = await requestInterviews(request, `/${interviewId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  });
  return response.json();
}
