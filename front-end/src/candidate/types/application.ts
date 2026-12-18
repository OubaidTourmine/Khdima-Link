import type { WorkMode } from "./job";

export interface ApplicationData {
    jobId: number;
    cvId: number;
    applicationNote?: string;
}

export interface HiringCv {
    id: number;
    filename: string;
    sizeBytes: number;
    updatedAt?: string;
    isDefault: boolean;
}

export type ApplicationStatus = 'Submitted' | 'Under Review' | 'Shortlisted' | 'Interview' | 'Accepted' | 'Rejected';

export interface ApplicationRecord {
    id: string;
    jobId: number;
    cvFileName?: string;
    submittedAt: string;
    submittedTime?: string;
    status: ApplicationStatus;
    reference?: string;
    jobTitle: string;
    jobSummary?: string;
    company: string;
    location: string;
    workMode?: WorkMode;
    applicationNote?: string;
    updatedAt: string;
    statusHistory: ApplicationStatusEvent[];
    interview?: InterviewDetails;
}

export interface ApplicationStatusEvent {
    status: ApplicationStatus;
    date: string;
    description: string;
}

export interface InterviewDetails {
    interviewDate: string;
    interviewTime: string;
    interviewFormat: string;
    meetingLink?: string;
    confirmationStatus: 'Confirmed' | 'Pending' | 'Cancelled';
}
