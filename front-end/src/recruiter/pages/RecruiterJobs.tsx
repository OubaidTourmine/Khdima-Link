import { useEffect, useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import {
  createRecruiterJob, getRecruiterJob, getRecruiterJobsPage, JOBS_BASE_URL,
  runJobAction, updateRecruiterJob, type JobAction,
} from '../services/recruiterJobsService';
import type { CreateRecruiterJobInput, RecruiterJobDetails, RecruiterJobFilter, RecruiterJobsPage, UpdateRecruiterJobInput } from '../types/recruiterJob';
import { RecruiterJobCard } from '../components/ui/RecruiterJobCard';
import { RecruiterJobForm } from '../components/ui/RecruiterJobForm';
import { RecruiterLayout } from '../components/site/RecruiterLayout';
import { SearchFilters } from '../components/ui/SearchFilters';

const statusOptions = [
  { value: 'ALL', label: 'All' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'CLOSED', label: 'Closed' },
] as const;

const sortOptions = [
  { label: 'Recently updated', sort: 'updatedAt', order: 'desc' },
  { label: 'Least recently updated', sort: 'updatedAt', order: 'asc' },
  { label: 'Newest first', sort: 'createdAt', order: 'desc' },
  { label: 'Oldest first', sort: 'createdAt', order: 'asc' },
  { label: 'Title A–Z', sort: 'title', order: 'asc' },
  { label: 'Title Z–A', sort: 'title', order: 'desc' },
  { label: 'Job ID ascending', sort: 'id', order: 'asc' },
  { label: 'Job ID descending', sort: 'id', order: 'desc' },
] as const;

const pageSize = 5;
type JobsQuery = { search: string; status: RecruiterJobFilter; page: number; sorting: typeof sortOptions[number] };

const actionResult = {
  publish: { notice: 'Job published.', status: 'PUBLISHED' },
  close: { notice: 'Job closed.', status: 'CLOSED' },
  reopen: { notice: 'Job reopened.', status: 'PUBLISHED' },
  delete: { notice: 'Draft deleted.', status: 'DRAFT' },
} as const;

export function RecruiterJobs() {
  const { request } = useAuthenticatedApi(JOBS_BASE_URL);
  const [jobsPage, setJobsPage] = useState<RecruiterJobsPage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState<JobsQuery>({ search: '', status: 'ALL', page: 1, sorting: sortOptions[0] });
  const [form, setForm] = useState<{ mode: 'create' } | { mode: 'edit'; job: RecruiterJobDetails } | null>(null);
  const [pendingAction, setPendingAction] = useState<{ type: 'edit' | JobAction; jobId: number } | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadJobsPage() {
      setIsLoading(true);
      setListError('');

      try {
        const { sorting, ...filters } = query;
        const result = await getRecruiterJobsPage(request, { ...filters, ...sorting, limit: pageSize }, controller.signal);
        if (controller.signal.aborted) return;

        const lastPage = Math.max(1, result.totalPages);
        if (query.page > lastPage) {
          setQuery((current) => current === query ? { ...current, page: lastPage } : current);
          return;
        }

        setJobsPage(result);
        setIsLoading(false);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setListError(cause instanceof Error ? cause.message : 'Could not load recruiter jobs.');
        setIsLoading(false);
      }
    }

    void loadJobsPage();
    return () => controller.abort();
  }, [query, request]);

  async function handleCreateJob(input: CreateRecruiterJobInput) {
    await createRecruiterJob(request, input);
    setQuery(current => ({ ...current, search: '', status: 'DRAFT', page: 1 }));
    closeForm();
    setNotice('Draft saved.');
  }

  function closeForm() {
    setForm(null);
    window.scrollTo(0, 0);
  }

  async function handleEdit(jobId: number) {
    setError('');
    setNotice('');
    setPendingAction({ type: 'edit', jobId });

    try {
      const job = await getRecruiterJob(request, jobId);
      setForm({ mode: 'edit', job });
      window.scrollTo(0, 0);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not load the job.');
    } finally {
      setPendingAction(null);
    }
  }

  async function handleUpdateJob(jobId: number, input: UpdateRecruiterJobInput) {
    await updateRecruiterJob(request, jobId, input);
    setQuery((current) => ({ ...current }));
    closeForm();
    setNotice('Changes saved.');
  }

  async function handleAction(action: JobAction, jobId: number, title: string) {
    if (action === 'delete' && !window.confirm(`Delete the draft “${title}”? This cannot be undone.`)) return;
    setError('');
    setNotice('');
    setPendingAction({ type: action, jobId });

    try {
      await runJobAction(request, jobId, action);
      const { notice, status } = actionResult[action];
      setQuery(current => action === 'delete'
        ? { ...current }
        : { ...current, page: 1, status: current.status === 'ALL' ? 'ALL' : status });
      setNotice(notice);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not ${action} the job.`);
    } finally {
      setPendingAction(null);
    }
  }

  if (form?.mode === 'create') {
    return <RecruiterJobForm onSave={handleCreateJob} onCancel={closeForm} />;
  }

  if (form?.mode === 'edit') {
    return <RecruiterJobForm job={form.job} onUpdate={(input) => handleUpdateJob(form.job.id, input)} onCancel={closeForm} />;
  }

  const hasFilters = Boolean(query.search.trim()) || query.status !== 'ALL';
  const jobs = jobsPage?.jobs ?? [];

  return (
    <RecruiterLayout>
      <main className="flex min-w-0 flex-col gap-6 p-4 sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <RecruiterPageHeading title="Job Management" description="Manage drafts and published jobs for your company." />
          </div>
          {jobsPage && (
            <button
              type="button"
              disabled={Boolean(pendingAction)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-primary-fixed-dim disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
              onClick={() => {
                setError('');
                setNotice('');
                setForm({ mode: 'create' });
                window.scrollTo(0, 0);
              }}
            >
              <span aria-hidden="true" className="flex shrink-0"><Icon name="add" className="text-[18px]" /></span>
              Create Job
            </button>
          )}
        </header>
        {notice && <p role="status" className="text-sm font-semibold">{notice}</p>}
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        {listError && (
          <div role="alert" className="text-sm text-error">
            {listError}
            <button type="button" className="ml-3 font-semibold underline" onClick={() => setQuery(current => ({ ...current }))}>Retry</button>
          </div>
        )}
        {isLoading && <p role="status" className="text-sm text-secondary">Loading jobs…</p>}

        {jobsPage && (
          <>
            <SearchFilters
              search={query.search}
              onSearch={search => setQuery(current => ({ ...current, search: search.slice(0, 200), page: 1 }))}
              placeholder="Search jobs by title..."
              filterLabel="Filter job postings by status"
              options={statusOptions}
              selected={query.status}
              onSelect={status => setQuery(current => ({ ...current, status, page: 1 }))}
            >
              <label className="relative flex min-h-12 shrink-0 items-center rounded-xl bg-surface-container-low text-sm font-semibold transition-colors hover:bg-surface-container focus-within:ring-2 focus-within:ring-primary sm:self-start xl:self-center">
                <span aria-hidden="true" className="pointer-events-none absolute left-3 flex text-secondary">
                  <Icon name="sort" className="text-xl" />
                </span>
                <select
                  aria-label="Sort jobs by"
                  value={query.sorting.label}
                  onChange={event => {
                    const sorting = sortOptions.find(option => option.label === event.target.value);
                    if (sorting) setQuery(current => ({ ...current, sorting, page: 1 }));
                  }}
                  className="min-h-12 w-full cursor-pointer appearance-none bg-transparent pr-10 pl-10 outline-none"
                >
                  {sortOptions.map(({ label }) => <option key={label}>{label}</option>)}
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 flex text-secondary">
                  <Icon name="expand_more" className="text-xl" />
                </span>
              </label>
            </SearchFilters>

            {!isLoading && !listError && jobs.length === 0 && !hasFilters && <p className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-secondary shadow-sm">No job postings yet.</p>}
            {!isLoading && !listError && jobs.length === 0 && hasFilters && (
              <div className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-secondary shadow-sm">
                <p>No jobs match your filters.</p>
                <button
                  type="button"
                  className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-surface-container px-5 py-2.5 text-sm font-bold text-on-surface transition-colors hover:bg-surface-container-high motion-reduce:transition-none"
                  onClick={() => setQuery(current => ({ ...current, search: '', status: 'ALL', page: 1 }))}
                >
                  <span aria-hidden="true" className="flex shrink-0"><Icon name="restart_alt" className="text-[18px]" /></span>
                  Reset filters
                </button>
              </div>
            )}
            {!isLoading && !listError && jobs.length > 0 && (
              <ul className="flex flex-col gap-4">
                {jobs.map((job) => (
                  <RecruiterJobCard
                    key={job.id}
                    job={job}
                    onEdit={handleEdit}
                    onAction={handleAction}
                    disabled={Boolean(pendingAction)}
                    pending={pendingAction?.jobId === job.id ? pendingAction.type : undefined}
                  />
                ))}
              </ul>
            )}
            {jobsPage.totalPages > 1 && !listError && (
              <nav aria-label="Job management pagination" className="flex items-center justify-center gap-3 sm:gap-4 max-sm:[&>button]:px-3">
                <button
                  type="button"
                  disabled={isLoading || jobsPage.page <= 1}
                  onClick={() => setQuery((current) => ({ ...current, page: jobsPage.page - 1 }))}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-surface-container px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  <span aria-hidden="true" className="flex shrink-0"><Icon name="chevron_left" className="text-[18px]" /></span>
                  <span className="max-sm:sr-only">Previous</span>
                </button>
                <span aria-live="polite" className="text-sm text-secondary">
                  Page {jobsPage.page} of {jobsPage.totalPages}
                </span>
                <button
                  type="button"
                  disabled={isLoading || jobsPage.page >= jobsPage.totalPages}
                  onClick={() => setQuery((current) => ({ ...current, page: jobsPage.page + 1 }))}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-surface-container px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                >
                  <span className="max-sm:sr-only">Next</span>
                  <span aria-hidden="true" className="flex shrink-0"><Icon name="chevron_right" className="text-[18px]" /></span>
                </button>
              </nav>
            )}
          </>
        )}
      </main>
    </RecruiterLayout>
  );
}
