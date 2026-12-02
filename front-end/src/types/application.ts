

export interface ApplicationData {
    jobId: number;
    cvId: number;
    applicationNote?: string;
}

export interface SavedCv {
    id: number;
    filename: string;
    sizeBytes: number;
    updatedAt?: string;
    isDefault: boolean;
}

export type ApplicationStatus = 'Submitted' | 'Under Review' | 'Interview' | 'Accepted' | 'Rejected';

export interface ApplicationRecord {
    id: number;
    jobId: number;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    cvFileName: string;
    submittedAt: string;
    status: ApplicationStatus;
}


