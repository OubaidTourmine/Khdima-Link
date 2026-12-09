import type {
    InterviewStatus,
    InterviewFormat,
} from '../../types/interview';

export type RecruiterInterview = {
    id: string;
    candidateName: string;
    candidateInitials: string;
    jobTitle: string;
    startsAt: string;
    endsAt: string;
    status: InterviewStatus;
    format: InterviewFormat;
    locationUrl?: string;
};