import type { InterviewFormat } from '../../types/interview';
import type {
    AllowedInterviewDuration,
    LocalInterviewTime,
    SupportedInterviewTimezone,
} from '../services/recruiterInterviewsService';

export type InterviewDecision = 'pending' | 'accepted' | 'rejected';
export type InterviewConfirmationAction = 'complete' | 'accept' | 'reject';

export type InterviewSchedule = {
    startsAt: string;
    endsAt: string;
    timeZone: SupportedInterviewTimezone;
    durationMinutes?: AllowedInterviewDuration;
    local?: LocalInterviewTime;
    format: InterviewFormat;
    meetingUrl: string;
    address: string;
};

type Candidate = {
    id: string;
    interviewId?: number | null;
    applicationId?: number;
    jobId?: number;
    candidateName: string;
    candidateInitials: string;
    jobTitle: string;
    companyName?: string;
};

export type RecruiterInterviewDetails = Candidate & (
    | { status: 'not-scheduled'; schedule: null; decision: InterviewDecision }
    | { status: 'upcoming'; schedule: InterviewSchedule; decision: 'pending' }
    | { status: 'completed'; schedule: InterviewSchedule; decision: InterviewDecision }
);
