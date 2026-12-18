import { RecruiterLayout } from "../components/site/RecruiterLayout";
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { useState, useEffect } from 'react';
import type { RecruiterJob } from '../types/recruiterJob';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { listApplicationJobs, RECRUITER_HIRING_URL } from '../services/recruiterApplicationsService';
import { RecruiterApplicationJobCard } from '../components/ui/RecruiterApplicationJobCard';
import { SearchFilters } from '../components/ui/SearchFilters';

const tabs = [
    { label: 'All Roles', value: 'ALL' },
    { label: 'Active', value: 'PUBLISHED' },
    { label: 'Closed', value: 'CLOSED' }
] as const;



export function RecruiterApplications() {
    const { request } = useAuthenticatedApi(RECRUITER_HIRING_URL);
    const [jobs, setJobs] = useState<RecruiterJob[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const searchTerm = search.trim().toLowerCase();

    const availableJobs = jobs.filter(job => job.status === 'PUBLISHED' || job.status === 'CLOSED');

    const [status, setStatus] = useState<'ALL' | 'PUBLISHED' | 'CLOSED'>('ALL');
    const visibleJobs = availableJobs.filter(job =>
        (status === 'ALL' || job.status === status) && job.title.toLowerCase().includes(searchTerm)
    );

    useEffect(() => {
        const controller = new AbortController();

        listApplicationJobs(request, controller.signal)
            .then((jobs) => {
                if (!controller.signal.aborted) setJobs(jobs);
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Failed to load jobs.');
            })
            .finally(() => {
                if (!controller.signal.aborted) setIsLoading(false);
            });

        return () => controller.abort();
    }, [request]);

    return (
        <RecruiterLayout>
            <main className="flex min-w-0 flex-col gap-6 p-4 sm:p-8">
                <header>
                    <RecruiterPageHeading title="Applications" description="Choose a job to view its applications." />
                </header>
                <SearchFilters
                    search={search}
                    onSearch={setSearch}
                    placeholder="Search jobs by title..."
                    filterLabel="Application job status"
                    options={tabs}
                    selected={status}
                    onSelect={setStatus}
                />
                <div className="flex flex-col gap-4">
                    {isLoading && <p role="status" className="text-sm text-secondary">Loading jobs…</p>}
                    {error && <p role="alert" className="text-sm text-error">{error}</p>}
                    {!isLoading && !error && visibleJobs.length === 0 && (
                        <p role="status" className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-secondary shadow-sm">
                            {availableJobs.length === 0 ? 'No published or closed jobs yet.' : 'No jobs match the current filters.'}
                        </p>
                    )}
                    {visibleJobs.map(job => (
                        <RecruiterApplicationJobCard
                            key={job.id}
                            job={job}
                        />
                    ))}
                </div>
            </main>
        </RecruiterLayout>
    );
}
