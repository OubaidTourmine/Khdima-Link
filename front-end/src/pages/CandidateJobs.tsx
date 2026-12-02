import { useEffect, useState, type FormEvent } from 'react';
import { JobCard } from '../components/candidate/JobCard';
import { Sidebar } from '../components/candidate/Sidebar';
import { Topbar } from '../components/candidate/Topbar';
import type { WorkModeFilter, } from '../components/candidate/jobFilter';
import type { Job } from '../types/job';
import { getJobs } from '../services/jobsService';



export function CandidateJobs() {

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;
  const [totalJobs, setTotalJobs] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const [keywordInput, setKeywordInput] = useState('');
  const [locationInput, setLocationInput] = useState('');


  const [searchText, setSearchText] = useState('');
  const [location, setLocation] = useState('');
  const [workMode, setWorkMode] = useState<WorkModeFilter>('All');


  useEffect(() => {
  let ignore = false;

  async function loadJobs() {
    try {
      setIsLoading(true);
      setJobsError(null);

      const result = await getJobs({
        search: searchText,
        location,
        workMode: workMode === 'All'
          ? undefined
          : workMode,
        page: currentPage,
        limit: pageSize,
      });

      if (!ignore) {
        setJobs(result.jobs);
        setCurrentPage(result.page);
        setTotalJobs(result.total);
        setTotalPages(result.totalPages);
      }
    } catch (error) {
      if (!ignore) {
        setJobsError(
          error instanceof Error
            ? error.message
            : 'Something went wrong while loading jobs',
        );
      }
    } finally {
      if (!ignore) {
        setIsLoading(false);
      }
    }
  }

  loadJobs();

  return () => {
    ignore = true;
  };
}, [searchText, location, workMode, currentPage, pageSize]);


  const workModeOptions: WorkModeFilter[] = [
    'All',
    'Remote',
    'Hybrid',
    'On-Site',
  ];



  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();  // for refreshing page
    setSearchText(keywordInput);
    setLocation(locationInput);
  }

  return (
    <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
      <Sidebar />
      <div className="min-w-0 flex-1">
        <Topbar />
        <main className="p-4 sm:p-8">
          
          <p className="mt-2 text-secondary">Find your next opportunity.</p>

          <section className="mt-6" aria-labelledby="available-jobs-heading">
            <h2 id="available-jobs-heading" className="text-xl font-bold">
              Available jobs
            </h2>

            {/* START: Replaced search/city/clear-filter section */}
            <form
              onSubmit={handleSearch}
              className="mt-4 rounded-3xl bg-surface-container-lowest p-2 shadow-[0_12px_35px_rgba(23,27,43,0.08)]"
            >
              <div className="flex flex-col gap-2 lg:flex-row">
                <label className="flex min-h-16 flex-1 items-center gap-3 rounded-2xl bg-surface-container-low px-5">
                  <span className="sr-only">Job title, keywords, or company</span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-6 w-6 shrink-0 fill-none stroke-secondary"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-4-4" />
                  </svg>
                  <input
                    type="search"
                    placeholder="Job title, keywords, or company"
                    value={keywordInput}
                    onChange={(event) => setKeywordInput(event.target.value)}
                    className="w-full bg-transparent text-base text-on-surface outline-none placeholder:text-secondary"
                  />
                </label>

                <label className="flex min-h-16 flex-1 items-center gap-3 rounded-2xl bg-surface-container-low px-5">
                  <span className="sr-only">Location or remote</span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-6 w-6 shrink-0 fill-none stroke-secondary"
                    strokeWidth="2"
                  >
                    <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                  <input
                    type="search"
                    placeholder="Location or 'Remote'"
                    value={locationInput}
                    onChange={(event) => setLocationInput(event.target.value)}
                    className="w-full bg-transparent text-base text-on-surface outline-none placeholder:text-secondary"
                  />
                </label>

                <button
                  type="submit"
                  className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-primary-container px-8 text-base font-bold text-on-primary-container transition hover:bg-primary-fixed-dim"
                >
                  Find Jobs
                  <span aria-hidden="true" className="text-2xl font-normal">
                    →
                  </span>
                </button>
              </div>
            </form>

            <div className="my-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {workModeOptions.map((option) => {
                  const isSelected = workMode === option;

                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setCurrentPage(1);
                        setWorkMode(option);
                      }}
                      className={`rounded-full px-5 py-3 text-sm transition ${
                        isSelected
                          ? 'bg-inverse-surface text-inverse-on-surface'
                          : 'bg-surface-container-low text-secondary hover:bg-surface-container'
                      }`}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>

              <p className="flex items-center gap-2 text-sm text-secondary">
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-primary text-xs font-bold text-primary"
                >
                  ✓
                </span>
                Showing {jobs.length} of {totalJobs} verified tech opportunities
              </p>
            </div>
            {/* END: Replaced search/city/clear-filter section */}

            {isLoading ? (
              <p>Loading jobs...</p>
            ) : jobsError ? (
              <p className="text-error">{jobsError}</p>
            ) : jobs.length === 0 ? (
              <p>No jobs match your filters.</p>
            ) : (
              jobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                />
              ))
            )}
          </section>
          {totalPages > 1 && (
            <nav
              aria-label="Jobs pagination"
              className="mt-6 flex items-center justify-center gap-4"
            >
              <button
                type="button"
                disabled={isLoading || currentPage === 1}
                onClick={() => {
                  setCurrentPage((page) =>
                    Math.max(1, page - 1),
                  );
                }}
                className="rounded-lg border border-outline-variant px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>

              <span className="text-sm text-secondary">
                Page {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                disabled={
                  isLoading || currentPage >= totalPages
                }
                onClick={() => {
                  setCurrentPage((page) =>
                    Math.min(totalPages, page + 1),
                  );
                }}
                className="rounded-lg border border-outline-variant px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </nav>
          )}

        </main>
      </div>
    </div>
  );
}
