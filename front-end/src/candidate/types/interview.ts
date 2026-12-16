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
    applicationId?: number;
    companyName: string;
    companyInitial: string;
    jobTitle: string;
    startsAt: string;
    endsAt: string;
    durationMinutes?: number;
    timezone?: 'GMT' | 'CET' | 'EST' | 'CST' | 'PST';
    local?: {
        date: string;
        startTime: string;
        endTime: string;
    };
    typeLabel?: string;
    locationUrl?: string;
    status: InterviewStatus;
    format: InterviewFormat;
};
