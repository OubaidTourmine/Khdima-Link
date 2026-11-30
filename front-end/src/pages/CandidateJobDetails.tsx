import { useEffect, useState } from 'react';
import { JobDetails } from '../components/candidate/JobDetails';
import { Sidebar } from '../components/candidate/Sidebar';
import { Topbar } from '../components/candidate/Topbar';
import { getJobById } from '../services/jobsService';
import type { Job } from '../types/job';

interface CandidateJobDetailsProps {
  jobId: number;
  onApply: (path: string) => void;
}

export function CandidateJobDetails({ jobId, onApply }: CandidateJobDetailsProps) {
  const [job, setJob] = useState<Job | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function loadJob() {
      try {
        setIsLoading(true);
        setError(null);
        const result = await getJobById(jobId);

        if (!ignore) {
          setJob(result);
        }
      } catch (loadError) {
        if (!ignore) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Something went wrong while loading this job',
          );
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    void loadJob();

    return () => {
      ignore = true;
    };
  }, [jobId]);

  return (
    <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <Topbar />
        <main className="p-4 sm:p-8">
          <a
            href="/candidate/jobs"
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-secondary transition hover:bg-surface-container"
          >
            Back to jobs
          </a>

          <div className="mt-4">
            {isLoading ? (
              <p className="rounded-2xl bg-surface-container-lowest p-6 text-secondary">
                Loading job details...
              </p>
            ) : error ? (
              <div className="rounded-2xl bg-error-container p-6 text-on-error-container">
                <p className="font-semibold">{error}</p>
                <a href="/candidate/jobs" className="mt-3 inline-block underline">
                  Return to jobs
                </a>
              </div>
            ) : job ? (
              <JobDetails job={job} onApply={onApply} />
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
