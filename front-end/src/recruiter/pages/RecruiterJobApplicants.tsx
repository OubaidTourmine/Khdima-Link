import { RecruiterLayout } from "../components/site/RecruiterLayout";
import { RecruiterPageHeading } from '../components/ui/RecruiterPageHeading';
import { useState, useEffect } from "react";
import type { RecruiterApplicationStatus } from "../types/recruiterApplication";
import { useAuthenticatedApi } from "../../hooks/useAuthenticatedApi";
import { listJobApplications, RECRUITER_HIRING_URL } from "../services/recruiterApplicationsService";
import { RecruiterApplicantCard } from "../components/ui/RecruiterApplicantCard";
import { Icon } from '../../components/ui/Icon';
import { BackLink } from '../../components/ui/BackLink';
import { SearchFilters } from '../components/ui/SearchFilters';

interface RecruiterJobApplicantsProps {
    jobId: number;
}

const pageSize = 5;

export function RecruiterJobApplicants({ jobId }: RecruiterJobApplicantsProps) {
    const { request } = useAuthenticatedApi(RECRUITER_HIRING_URL);
    const [applications, setApplications] = useState<Awaited<ReturnType<typeof listJobApplications>>['applications']>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<Exclude<RecruiterApplicationStatus, 'SUBMITTED'> | 'ALL'>('ALL');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalApplications, setTotalApplications] = useState(0);

    const [search, setSearch] = useState('');
    const searchTerm = search.trim().toLowerCase();
    const visibleApplications = applications.filter(({ id, candidateId }) => {
        const label = candidateId === null ? `applicant #${id}` : `candidate #${candidateId}`;
        return label.includes(searchTerm);
    });

    const tabs = [
    { label: 'All', value: 'ALL' },
    { label: 'Under Review', value: 'UNDER_REVIEW' },
    { label: 'Shortlisted', value: 'SHORTLISTED' },
    { label: 'Interview', value: 'INTERVIEW' },
    { label: 'Accepted', value: 'ACCEPTED' },
    { label: 'Rejected', value: 'REJECTED' }
    ] as const;

    useEffect(() => {
        let controller: AbortController | undefined;

        async function loadApplications() {
            controller?.abort();
            const nextController = new AbortController();
            controller = nextController;
            setIsLoading(true);
            setError(null);

            try {
                const data = await listJobApplications(request, jobId, status, page, pageSize, nextController.signal);
                if (nextController.signal.aborted) return;
                if (page > data.totalPages) {
                    setPage(data.totalPages);
                    return;
                }
                setApplications(data.applications);
                setTotalPages(data.totalPages);
                setTotalApplications(data.totalApplications);
            } catch (err) {
                if (!nextController.signal.aborted) {
                    setError(err instanceof Error ? err.message : 'Could not load applicants.');
                }
            } finally {
                if (!nextController.signal.aborted) setIsLoading(false);
            }
        }

        function reloadOnPageRestore(event: PageTransitionEvent) {
            if (event.persisted) void loadApplications();
        }

        void loadApplications();
        window.addEventListener('pageshow', reloadOnPageRestore);
        return () => {
            controller?.abort();
            window.removeEventListener('pageshow', reloadOnPageRestore);
        };
    }, [request, jobId, status, page]);

    return (
    <RecruiterLayout>
        <main className="p-6">

            {/* Back navigation */}
            <div className="mb-4">
                <BackLink href="/recruiter/applications">Back to Applications</BackLink>
            </div>

            <RecruiterPageHeading
                title={`Applications for job #${jobId}`}
                description="Review applicants for this position."
            />

            <div className="mt-6">
                <SearchFilters
                    grouped
                    search={search}
                    onSearch={setSearch}
                    placeholder="Search by ID on this page..."
                    filterLabel="Filter applicants by status"
                    options={tabs}
                    selected={status}
                    onSelect={value => {
                        setSearch('');
                        setStatus(value);
                        setPage(1);
                    }}
                />
            </div>

            {/* Applicant list */}
            <div className="mt-6">
                {isLoading ? (
                    <p role="status">
                        Loading applicants...
                    </p>
                ) : error ? (
                    <p role="alert" className="text-red-600">
                        {error}
                    </p>
                ) : visibleApplications.length === 0 ? (
                    <div className="rounded-2xl bg-white p-10 text-center text-secondary">
                        {searchTerm ? 'No matching applicants on this page.' : status !== 'ALL'
                            ? 'No applicants match this status.'
                            : 'No applications yet.'}
                    </div>
                ) : (
                    <div className="space-y-3">
                        {visibleApplications.map(application => (
                            <RecruiterApplicantCard
                                key={application.id}
                                application={application}
                                jobId={jobId}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* Pagination */}
            {!isLoading && !error && totalApplications > 0 && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">

                    <p className="text-sm text-secondary">
                        Showing {visibleApplications.length} of {totalApplications} applicants
                    </p>

                    <div className="flex w-full items-center justify-between gap-2 sm:w-auto">

                        {/* Previous page */}
                        <button
                            type="button"
                            aria-label="Previous page"
                            disabled={page === 1}
                            onClick={() => setPage(prev => prev - 1)}
                            className="cursor-pointer rounded-lg bg-white p-2 disabled:opacity-40"
                        >
                            <Icon name="chevron_left" />
                        </button>

                        {/* Page numbers */}
                        <span className="text-sm text-secondary sm:hidden" aria-live="polite">
                            Page {page} of {totalPages}
                        </span>
                        {Array.from({ length: Math.min(totalPages, 5) }, (_, index) => {
                            const pageNumber = Math.max(1, Math.min(page - 2, totalPages - 4)) + index;

                            return (
                                <button
                                    key={pageNumber}
                                    type="button"
                                    onClick={() => setPage(pageNumber)}
                                    aria-current={page === pageNumber ? 'page' : undefined}
                                    className={`hidden cursor-pointer rounded-lg px-4 py-2 text-sm sm:block ${
                                        page === pageNumber
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-white'
                                    }`}
                                >
                                    {pageNumber}
                                </button>
                            );
                        })}

                        {/* Next page */}
                        <button
                            type="button"
                            aria-label="Next page"
                            disabled={page >= totalPages}
                            onClick={() => setPage(prev => prev + 1)}
                            className="cursor-pointer rounded-lg bg-white p-2 disabled:opacity-40"
                        >
                            <Icon name="chevron_right" />
                        </button>

                    </div>
                </div>
            )}

        </main>
    </RecruiterLayout>
)};
