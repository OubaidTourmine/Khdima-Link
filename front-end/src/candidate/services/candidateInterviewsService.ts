import type { AuthenticatedRequest } from '../../services/apiClient';
import type { Interview, InterviewStatus } from '../types/interview';
import { HIRING_BASE_URL } from './applicationService';

export { HIRING_BASE_URL };

interface LocalInterviewTime {
  date: string;
  startTime: string;
  endTime: string;
}

interface CandidateInterviewItemDto {
  id: number;
  applicationId: number;
  status: 'SCHEDULED' | 'COMPLETED';
  jobTitle: string;
  companyName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  timezone: 'GMT' | 'CET' | 'EST' | 'CST' | 'PST';
  local: LocalInterviewTime;
  format: 'VIDEO' | 'IN_PERSON';
  typeLabel: string;
}

interface CandidateInterviewDetailDto extends CandidateInterviewItemDto {
  meetingUrl: string | null;
  location: string | null;
}

interface CandidateInterviewListResponseDto {
  counts: {
    upcoming: number;
    completed: number;
  };
  items: CandidateInterviewItemDto[];
}

export interface CandidateInterviewListResult {
  counts: {
    upcoming: number;
    completed: number;
  };
  items: Interview[];
}

async function requestCandidateInterviews(
  request: AuthenticatedRequest,
  path: string,
  signal?: AbortSignal,
): Promise<Response> {
  const response = await request('/api/interviews' + path, { signal });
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

function mapCandidateInterview(dto: CandidateInterviewItemDto | CandidateInterviewDetailDto): Interview {
  const companyName = dto.companyName.trim() || 'Company';
  const companyInitial = companyName.charAt(0).toUpperCase() || 'C';
  const isVideo = dto.format === 'VIDEO';
  const detail = 'meetingUrl' in dto ? dto : null;

  return {
    id: String(dto.id),
    applicationId: dto.applicationId,
    companyName,
    companyInitial,
    jobTitle: dto.jobTitle.trim() || 'Job',
    startsAt: dto.startsAt,
    endsAt: dto.endsAt,
    durationMinutes: dto.durationMinutes,
    timezone: dto.timezone,
    local: dto.local,
    typeLabel: dto.typeLabel,
    locationUrl: detail
      ? (isVideo ? detail.meetingUrl ?? undefined : detail.location ?? undefined)
      : undefined,
    status: dto.status === 'SCHEDULED' ? 'upcoming' : 'completed',
    format: isVideo ? 'video' : 'in-person',
  };
}

export async function listCandidateInterviews(
  request: AuthenticatedRequest,
  tab: InterviewStatus,
  signal?: AbortSignal,
): Promise<CandidateInterviewListResult> {
  const query = new URLSearchParams({ status: tab });
  const response = await requestCandidateInterviews(request, `/me?${query.toString()}`, signal);
  const data: CandidateInterviewListResponseDto = await response.json();
  return {
    counts: data.counts,
    items: data.items.map(mapCandidateInterview),
  };
}

export async function getCandidateInterviewById(
  request: AuthenticatedRequest,
  interviewId: string,
  signal?: AbortSignal,
): Promise<Interview> {
  const response = await requestCandidateInterviews(
    request,
    `/me/${encodeURIComponent(interviewId)}`,
    signal,
  );
  const data: CandidateInterviewDetailDto = await response.json();
  return mapCandidateInterview(data);
}
