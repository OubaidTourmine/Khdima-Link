import { toLocalSchedule, normalizeTimezone } from "./interview-timezone.js";
import { deriveInterviewTypeLabel } from "./interview-types.js";
import type {
  CandidateInterviewDetailDto,
  InterviewFormatValue,
  InterviewListItemDto,
  InterviewStatusValue,
  RecruiterApplicationInterviewDetailDto,
  RecruiterInterviewListItemDto,
  RecruiterInterviewPageState,
} from "./interview-types.js";

export interface CandidateInterviewReadRecord {
  id: number;
  applicationId: number;
  status: InterviewStatusValue;
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  format: InterviewFormatValue;
  meetingUrl: string | null;
  location: string | null;
  application: {
    jobTitle: string | null;
    companyName: string | null;
    candidateName: string | null;
  };
}

export function toInterviewListItemDto(record: CandidateInterviewReadRecord): InterviewListItemDto {
  const timezone = normalizeTimezone(record.timezone);
  return {
    id: record.id,
    applicationId: record.applicationId,
    status: record.status,
    jobTitle: record.application.jobTitle ?? "Job",
    companyName: record.application.companyName ?? "Company",
    startsAt: record.startsAt.toISOString(),
    endsAt: new Date(record.startsAt.getTime() + record.durationMinutes * 60_000).toISOString(),
    durationMinutes: record.durationMinutes,
    timezone,
    local: toLocalSchedule(record.startsAt, record.durationMinutes, timezone),
    format: record.format,
    typeLabel: deriveInterviewTypeLabel(record.format),
  };
}

export function toCandidateInterviewDetailDto(record: CandidateInterviewReadRecord): CandidateInterviewDetailDto {
  return {
    ...toInterviewListItemDto(record),
    meetingUrl: record.format === "VIDEO" ? record.meetingUrl ?? null : null,
    location: record.format === "IN_PERSON" ? record.location ?? null : null,
  };
}

export function toRecruiterInterviewListItemDto(record: CandidateInterviewReadRecord): RecruiterInterviewListItemDto {
  return {
    ...toInterviewListItemDto(record),
    candidateName: record.application.candidateName?.trim() || "Candidate",
  };
}

export function deriveRecruiterPageState(
  applicationStatus: string,
  interviewStatus: InterviewStatusValue | null,
): RecruiterInterviewPageState {
  if (applicationStatus === "ACCEPTED") return "ACCEPTED";
  if (applicationStatus === "REJECTED") return "REJECTED";
  if (!interviewStatus) return "NOT_SCHEDULED";
  if (interviewStatus === "SCHEDULED") return "SCHEDULED";
  return "COMPLETED_PENDING_DECISION";
}

export interface RecruiterApplicationReadRecord {
  id: number;
  status: string;
  candidateName: string | null;
  candidateAvatarUrl: string | null;
  jobTitle: string | null;
  companyName: string | null;
  jobId: number;
  interview: Omit<CandidateInterviewReadRecord, "application"> | null;
}

export function toRecruiterApplicationInterviewDetailDto(
  app: RecruiterApplicationReadRecord,
): RecruiterApplicationInterviewDetailDto {
  const interview = app.interview
    ? toCandidateInterviewDetailDto({ ...app.interview, application: app })
    : null;
  return {
    application: {
      id: app.id,
      jobId: app.jobId,
      status: app.status,
      candidateName: app.candidateName?.trim() || "Candidate",
      candidateAvatarUrl: app.candidateAvatarUrl ?? null,
      jobTitle: app.jobTitle ?? "Job",
      companyName: app.companyName ?? "Company",
    },
    interview,
    state: deriveRecruiterPageState(app.status, app.interview?.status ?? null),
  };
}
