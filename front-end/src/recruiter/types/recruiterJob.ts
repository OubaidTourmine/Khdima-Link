export type RecruiterJobStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';

export interface RecruiterJob {
    id: number;
    title: string;
    location: string;
    workMode: 'REMOTE' | 'HYBRID' | 'ONSITE';
    status: RecruiterJobStatus;
    applicationsCount?: number | null;
}

export interface RecruiterJobResponse {
    jobs: RecruiterJob[];
}

export interface RecruiterJobsPage extends RecruiterJobResponse {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface CreateRecruiterJobInput {
    title: string;
    description: string;
    location: string;
    workMode: RecruiterJob['workMode'];
    jobType: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP';
    responsibilities: string[];
    requirements: string[];
}

export interface RecruiterJobDetails extends RecruiterJob {
    description: string;
    jobType: CreateRecruiterJobInput['jobType'] | null;
    responsibilities: string[];
    requirements: string[];
}

export type RecruiterJobFilter = 'ALL' | RecruiterJobStatus;


export type UpdateRecruiterJobInput = Partial<CreateRecruiterJobInput>;
