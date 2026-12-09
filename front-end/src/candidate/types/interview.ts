import type {
    InterviewStatus,
    InterviewFormat,
} from '../../types/interview';

export type {
    InterviewStatus,
    InterviewFormat,
} from '../../types/interview';

export type Interview = {
    id: string;
    companyName: string;
    companyInitial: string;
    jobTitle: string;
    startsAt: string;
    endsAt: string;
    locationUrl?: string;
    status: InterviewStatus;
    format: InterviewFormat;
};