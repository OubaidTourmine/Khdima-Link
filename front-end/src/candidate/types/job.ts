export type WorkMode = 'Remote' | 'Hybrid' | 'On-Site'
export type ApiWorkMode = 'REMOTE' | 'HYBRID' | 'ONSITE'

export interface JobsApiResponse {
  page: number;
  limit: number;
  skip: number;
  total: number;
  totalPages: number;
  jobs: ApiJob[];
}

export interface ApiJob {
  id: number;
  title: string;
  description: string;
  location: string;
  workMode: ApiWorkMode;
  companyName: string;
  companyId?: number;
  skills?: string[];
  requirements?: string[];
  responsibilities?: string[];
}

export interface Job {
  id: number;
  title: string;
  company: string;
  companyId?: number;
  city: string;
  skills: string[];
  description: string;
  workMode: WorkMode;
  requirements: string[];
  responsibilities?: string[];
}

export interface PaginatedJobs {
  jobs: Job[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CandidateJobApplyProps {
    jobId: number;
}
