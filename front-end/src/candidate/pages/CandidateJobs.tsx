import { candidateNavigationItems } from '../data/navigations';
import { useEffect, useState, type FormEvent } from 'react';
import { JobCard } from '../components/ui/JobCard';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { Icon } from '../../components/ui/Icon';
import type { WorkModeFilter } from '../utils/jobFilter';
import type { Job } from '../types/job';
import { getJobs } from '../services/jobsService';



const sortOptions = [
  { label: 'Newest first', sort: 'createdAt', order: 'desc' },
  { label: 'Oldest first', sort: 'createdAt', order: 'asc' },
  { label: 'Title A–Z', sort: 'title', order: 'asc' },
  { label: 'Title Z–A', sort: 'title', order: 'desc' },
] as const;

export function CandidateJobs() {
  const [sorting, setSorting] = useState<typeof sortOptions[number]>();

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;
  // const [totalJobs, setTotalJobs] = useState(0);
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
          sorting,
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
          // setTotalJobs(result.total);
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
  }, [searchText, location, workMode, currentPage, pageSize, sorting]);


  const workModeOptions: WorkModeFilter[] = [
    'All',
    'Remote',
    'Hybrid',
    'On-Site',
  ];



  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();  // for refreshing page
    setSearchText(keywordInput);
    setCurrentPage(1);
    setLocation(locationInput);
  }

  return (
    <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
      <Sidebar
        items={candidateNavigationItems}
        activePath="/candidate/jobs"
        navigationLabel="Candidate navigation"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar pageTitle="Jobs" workspaceTitle="Candidate Workspace" />
        <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-8">
          <header>
            <h1 className="text-3xl font-extrabold tracking-tight">Available Jobs</h1>
            <p className="mt-1.5 text-body-md text-secondary">Find your next opportunity.</p>
          </header>

          <form
            onSubmit={handleSearch}
            className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_4px_24px_rgba(23,27,43,0.06)] transition-shadow duration-300 focus-within:shadow-md md:flex-row md:items-center md:gap-0"
          >
            <label className="group flex min-h-14 min-w-0 flex-1 items-center gap-3 px-5">
              <span className="sr-only">
                Job title, keywords, or company
              </span>

              <span
                aria-hidden="true"
                className="flex shrink-0 text-slate-400 transition-colors group-focus-within:text-on-surface"
              >
                <Icon name="search" className="text-[24px]" />
              </span>

              <input
                type="search"
                placeholder="Job title, keywords, or company"
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                className="min-w-0 flex-1 bg-transparent py-3 text-[15px] text-on-surface outline-none placeholder:text-slate-400"
              />
            </label>

            <div
              aria-hidden="true"
              className="mx-5 h-px bg-slate-200 md:mx-0 md:h-8 md:w-px"
            />

            <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-surface-container-low px-4 focus-within:ring-2 focus-within:ring-primary">
              <span className="sr-only">Location or remote</span>
              <span aria-hidden="true" className="flex shrink-0 text-secondary">
                <Icon name="location_on" className="text-xl" />
              </span>
              <input
                type="search"
                placeholder="Location or 'Remote'"
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
                className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-secondary"
              />
            </label>

            <button
              type="submit"
              className="md:ml-3 inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-primary-fixed-dim motion-reduce:transition-none"
            >
              Find Jobs
              <span aria-hidden="true" className="flex"><Icon name="arrow_forward" className="text-lg" /></span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="group"
              aria-label="Filter jobs by work mode"
              className="grid w-full grid-cols-2 gap-1.5 rounded-xl bg-surface-container p-1.5 sm:inline-flex sm:w-auto"
            >
              {workModeOptions.map((option) => {
                const isSelected = workMode === option;
                const activeClasses = isSelected
                  ? 'bg-inverse-surface text-white shadow-sm'
                  : 'text-secondary hover:text-on-surface';

                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setCurrentPage(1);
                      setWorkMode(option);
                    }}
                    className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors motion-reduce:transition-none ${activeClasses}`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            <label className="relative flex min-h-12 w-full items-center rounded-xl bg-surface-container-low text-sm font-semibold transition-colors hover:bg-surface-container focus-within:ring-2 focus-within:ring-primary sm:w-auto">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 flex text-secondary">
                <Icon name="sort" className="text-xl" />
              </span>
              <select
                aria-label="Sort jobs by"
                value={sorting?.label ?? ''}
                onChange={event => {
                  setSorting(sortOptions.find(option => option.label === event.target.value));
                  setCurrentPage(1);
                }}
                className="min-h-12 w-full cursor-pointer appearance-none bg-transparent pr-10 pl-10 outline-none"
              >
                <option value="">Sort by</option>
                {sortOptions.map(({ label }) => <option key={label}>{label}</option>)}
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-3 flex text-secondary">
                <Icon name="expand_more" className="text-xl" />
              </span>
            </label>
          </div>

          {isLoading ? (
            <p role="status" className="text-sm text-secondary">Loading jobs...</p>
          ) : jobsError ? (
            <p role="alert" className="rounded-2xl bg-white p-6 text-sm text-error shadow-sm">{jobsError}</p>
          ) : jobs.length === 0 ? (
            <p className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-secondary shadow-sm">
              No jobs match your filters.
            </p>
          ) : (
            <section className="flex flex-col gap-4" aria-label="Job results">
              {jobs.map((job) => <JobCard key={job.id} job={job} />)}
            </section>
          )}
          {totalPages > 1 && (
            <nav
              aria-label="Jobs pagination"
              className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 max-sm:[&>button]:px-3"
            >
              <button
                type="button"
                disabled={isLoading || currentPage === 1}
                onClick={() => {
                  setCurrentPage((page) =>
                    Math.max(1, page - 1),
                  );
                }}
                className="rounded-xl bg-surface-container px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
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
                className="rounded-xl bg-surface-container px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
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
