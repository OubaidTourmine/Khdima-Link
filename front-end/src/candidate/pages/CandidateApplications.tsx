import { candidateNavigationItems } from '../data/navigations';
import { Sidebar } from "../../components/site/Sidebar";
import { Topbar } from "../../components/site/Topbar";
import { Icon } from "../../components/ui/Icon";
import { ApplicationCard } from "../components/ui/ApplicationCard";
import { useMyApplications } from '../hooks/useMyApplications';
import { useState } from 'react';

const statusOptions = ['All', 'Submitted', 'Under Review', 'Shortlisted', 'Interview', 'Rejected', 'Accepted'] as const;
type StatusFilter = (typeof statusOptions)[number];

const pageSize = 4;

export function CandidateApplications() {
    const [searchText, setSearchText] = useState('');
    const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('All');
    const [currentPage, setCurrentPage] = useState(1);
    const { applications, isLoading, error, retry } = useMyApplications();
    const query = searchText.trim().toLowerCase();
    const filtered = applications.filter(application =>
        (selectedStatus === 'All' || application.status === selectedStatus) &&
        [application.jobTitle, application.company].some(value => value.toLowerCase().includes(query))
    );
    const totalPages = Math.ceil(filtered.length / pageSize);
    const page = Math.min(currentPage, Math.max(1, totalPages));
    const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={candidateNavigationItems}
                activePath="/candidate/applications"
                navigationLabel="Candidate navigation"
            />
            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar pageTitle="My Applications" workspaceTitle="Candidate Workspace" />
                <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-8">
                    <header>
                        <h1 className="text-3xl font-extrabold tracking-tight">My Applications</h1>
                        <p className="mt-1.5 text-body-md text-secondary">Track the status of your applications.</p>
                    </header>

                    {/* <div className="rounded-2xl bg-white p-2 shadow-sm"> */}
                    <div className="flex flex-col gap-4 rounded-2xl bg-white px-4 py-6 shadow-sm xl:flex-row xl:items-center xl:justify-between">
                        <label className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-surface-container-low px-4 xl:max-w-[450px]">

                            <span className="sr-only">
                                Search applications
                            </span>

                            <span aria-hidden="true" className="flex shrink-0 text-secondary">
                                <Icon name="search" className="text-xl" />
                            </span>

                            <input
                                type="search"
                                placeholder="Search by job title or company..."
                                value={searchText}
                                onChange={(event) => {
                                    setSearchText(event.target.value);
                                    setCurrentPage(1);
                                }}
                                className="min-w-0 flex-1 bg-transparent py-3 text-base text-on-surface outline-none placeholder:text-slate-400"
                            />

                        </label>
                        {/* </div> */}

                        <div
                            role="group"
                            aria-label="Filter applications by status"
                            className="grid grid-cols-2 gap-2 max-sm:[&>button:first-child]:col-span-2 sm:flex sm:flex-wrap sm:items-center"
                        >
                            {statusOptions.map((status) => {
                                const isSelected = selectedStatus === status;
                                const activeClasses = isSelected
                                    ? 'bg-on-surface text-white shadow-sm'
                                    : 'bg-surface-container-low text-secondary hover:bg-surface-container';

                                return (
                                    <button
                                        key={status}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => {
                                            if (isSelected) return;
                                            setSelectedStatus(status);
                                            setCurrentPage(1);
                                        }}
                                        className={`rounded-full px-1 py-2.5 text-sm font-semibold transition-colors sm:px-5 sm:py-2 ${activeClasses}`}
                                    >
                                        {status}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {isLoading ? (
                        <p role="status" className="text-sm text-secondary">Loading applications…</p>
                    ) : error ? (
                        <p role="alert" className="rounded-2xl bg-white p-6 text-sm text-error shadow-sm">{error} <button onClick={retry} className="underline">Retry</button></p>
                    ) : visible.length > 0 ? (
                        <section className="flex flex-col gap-4" aria-label="Application results">
                            {visible.map((application) => (
                                <ApplicationCard key={application.id} application={application} />
                            ))}
                        </section>
                    ) : (
                        <p className="rounded-2xl bg-white px-6 py-12 text-center text-sm text-secondary shadow-sm">
                            No applications match your search or filter.
                        </p>
                    )}

                    {totalPages > 1 && !error && (
                        <nav aria-label="Applications pagination" className="flex flex-wrap items-center justify-center gap-4">
                            <button
                                type="button"
                                disabled={isLoading || page === 1}
                                onClick={() => setCurrentPage(page - 1)}
                                className="rounded-xl bg-surface-container px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-surface-container-high disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                            >
                                Previous
                            </button>
                            <span aria-live="polite" className="text-sm text-secondary">
                                Page {page} of {totalPages}
                            </span>
                            <button
                                type="button"
                                disabled={isLoading || page === totalPages}
                                onClick={() => setCurrentPage(page + 1)}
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
