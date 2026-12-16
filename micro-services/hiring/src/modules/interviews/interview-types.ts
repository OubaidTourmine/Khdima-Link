export type SupportedTimezone = "PST" | "EST" | "CST" | "GMT" | "CET";
export type AllowedDurationMinutes = 30 | 45 | 60;
export type InterviewStatusValue = "SCHEDULED" | "COMPLETED";
export type InterviewFormatValue = "VIDEO" | "IN_PERSON";

export interface LocalInterviewTime {
  date: string;
  startTime: string;
  endTime: string;
}

export type RecruiterInterviewPageState =
  | "NOT_SCHEDULED"
  | "SCHEDULED"
  | "COMPLETED_PENDING_DECISION"
  | "ACCEPTED"
  | "REJECTED";

export function deriveInterviewTypeLabel(format: InterviewFormatValue): string {
  return format === "VIDEO" ? "Technical Video Call" : "In-Person Interview";
}

export interface InterviewListItemDto {
  id: number;
  applicationId: number;
  status: InterviewStatusValue;
  jobTitle: string;
  companyName: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  timezone: SupportedTimezone;
  local: LocalInterviewTime;
  format: InterviewFormatValue;
  typeLabel: string;
}

export interface CandidateInterviewDetailDto extends InterviewListItemDto {
  meetingUrl: string | null;
  location: string | null;
}

export interface RecruiterInterviewListItemDto extends InterviewListItemDto {
  candidateName: string;
}

export interface InterviewListResponseDto<TItem extends InterviewListItemDto> {
  counts: {
    upcoming: number;
    completed: number;
  };
  items: TItem[];
}

export interface RecruiterApplicationInterviewDetailDto {
  application: {
    id: number;
    jobId: number;
    status: string;
    candidateName: string;
    candidateAvatarUrl: string | null;
    jobTitle: string;
    companyName: string;
  };
  interview: CandidateInterviewDetailDto | null;
  state: RecruiterInterviewPageState;
}
