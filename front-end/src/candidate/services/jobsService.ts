import type {
  ApiJob,
  ApiWorkMode,
  Job,
  JobsApiResponse,
  PaginatedJobs,
  WorkMode,
} from '../types/job';

export interface GetJobsFilters {
  sorting?: { sort: 'createdAt' | 'title'; order: 'asc' | 'desc' };
  search?: string;
  location?: string;
  workMode?: WorkMode;
  page?: number;
  limit?: number;
}


const API_BASE_URL = (import.meta.env.VITE_JOBS_API_BASE_URL ?? '').replace(/\/+$/, '');

export async function getJobs( filters: GetJobsFilters = {}, ): Promise<PaginatedJobs> {

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 5;

    const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    });


    if (filters.search?.trim()) {
    params.set('search', filters.search.trim());
    }

    if (filters.location?.trim()) {
    params.set('location', filters.location.trim());
    }

    if (filters.workMode) {
    params.set(
        'workMode',
        mapWorkModeToApi(filters.workMode),
    );
    }
    if (filters.sorting) {
      params.set('sort', filters.sorting.sort);
      params.set('order', filters.sorting.order);
    }
    const response = await fetch( `${API_BASE_URL}/api/company-jobs/jobs?${params.toString()}`, );

  if (!response.ok) {
    throw new Error(`Failed to fetch jobs: ${response.status}`);
  }

  const data: JobsApiResponse = await response.json();

  return {
    jobs: data.jobs.map(mapApiJob),
    page: data.page,
    limit: data.limit,
    total: data.total,
    totalPages: data.totalPages,
  }
}

export async function getJobById(jobId: number, signal?: AbortSignal): Promise<Job> {
  const response = await fetch(
    `${API_BASE_URL}/api/company-jobs/jobs/${jobId}`,
    { signal },
  );

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Job not found');
    }

    throw new Error(`Failed to fetch job: ${response.status}`);
  }

  const data: ApiJob = await response.json();

  return mapApiJob(data);
}

function mapWorkModeToApi(workMode: WorkMode): ApiWorkMode {
  switch (workMode) {
    case 'Remote':
      return 'REMOTE';

    case 'Hybrid':
      return 'HYBRID';

    case 'On-Site':
      return 'ONSITE';
  }
}

function mapWorkMode(workMode: ApiWorkMode): WorkMode {
  switch (workMode) {
    case 'REMOTE':
      return 'Remote';

    case 'HYBRID':
      return 'Hybrid';

    case 'ONSITE':
      return 'On-Site';
  }
}


function mapApiJob(apiJob: ApiJob): Job {
  return {
    id: apiJob.id,
    title: apiJob.title,
    description: apiJob.description,
    company: apiJob.companyName,
    companyId: apiJob.companyId,
    city: apiJob.location,
    workMode: mapWorkMode(apiJob.workMode),
    skills: apiJob.skills ?? [],
    requirements: apiJob.requirements ?? [],
    responsibilities: apiJob.responsibilities ?? [],
  };
}
