import { BackLink } from '../../components/ui/BackLink';
import { candidateNavigationItems } from '../data/navigations';
import { Sidebar } from "../../components/site/Sidebar";
import { Topbar } from "../../components/site/Topbar";
import { ApplicationJourney } from "../components/ui/ApplicationJourney";
import { useMyApplications } from '../hooks/useMyApplications';
import { ApplicationMessageLink } from '../../components/ui/ApplicationMessageLink';

interface CandidateApplicationDetailsProps {
    applicationId: string;
}

export function CandidateApplicationDetails({ applicationId }: CandidateApplicationDetailsProps) {
    const { applications, error, isLoading, retry } = useMyApplications(applicationId);
    const application = applications.find(record => record.id === applicationId);

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
              items={candidateNavigationItems}
              activePath="/candidate/applications"
              navigationLabel="Candidate navigation"
            />
            <div className="min-w-0 flex-1">
                <Topbar pageTitle="Application Details" workspaceTitle="Candidate Workspace" />
                <main className="p-4 sm:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <BackLink href="/candidate/applications">Back to My Applications</BackLink>
                        {application && !error && !isLoading && (
                            <ApplicationMessageLink role="candidate" applicationId={application.id} status={application.status} />
                        )}
                    </div>

                    {isLoading ? (
                        <p role="status" className="mt-6">Loading application…</p>
                    ) : error ? (
                        <p role="alert" className="mt-6 text-error">
                            {error} <button onClick={retry} className="underline">Retry</button>
                        </p>
                    ) : application ? (
                        <>
                            <section className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-outline-variant/40 bg-white p-5">
                                <div aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-lg font-bold text-inverse-on-surface">
                                    {application.company.charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h1 className="text-xl font-bold">{application.jobTitle}</h1>
                                    <p className="mt-1 text-sm text-secondary">
                                        {application.company} · Applied {application.submittedAt}
                                    </p>
                                </div>
                                <span className={`rounded-full px-3 py-1 text-sm font-semibold ${application.status === 'Under Review'
                                    ? 'bg-primary-container text-on-primary-container'
                                    : 'bg-surface-container text-on-surface'
                                }`}>
                                    {application.status}
                                </span>
                            </section>
                            <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                                <ApplicationJourney application={application} />
                                <aside aria-label="Application summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                                    <section className="rounded-2xl border border-outline-variant/40 bg-white p-5 shadow-sm">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-secondary">{application.company}</p>
                                        <h2 className="mt-2 text-lg font-bold">{application.jobTitle}</h2>
                                        {application.jobSummary && (
                                            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-secondary">
                                                {application.jobSummary}
                                            </p>
                                        )}
                                    </section>
                                    <section className="rounded-2xl border border-outline-variant/40 bg-white p-5 shadow-sm">
                                        <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary">Submission Profile</h2>
                                        <dl className="mt-3 space-y-3 text-sm">
                                            <div className="flex flex-wrap justify-between gap-x-4">
                                                <dt className="text-secondary">Work mode</dt>
                                                <dd className="font-medium">{application.workMode ?? 'Unavailable'}</dd>
                                            </div>
                                            <div className="flex flex-wrap justify-between gap-x-4">
                                                <dt className="text-secondary">Applied at</dt>
                                                <dd className="font-medium">
                                                    <time dateTime={application.submittedTime
                                                        ? `${application.submittedAt}T${application.submittedTime}`
                                                        : application.submittedAt}>
                                                        {application.submittedAt}
                                                        {application.submittedTime && ` · ${application.submittedTime}`}
                                                    </time>
                                                </dd>
                                            </div>
                                            <div className="flex flex-wrap justify-between gap-x-4">
                                                <dt className="text-secondary">Location</dt>
                                                <dd className="font-medium">{application.location}</dd>
                                            </div>
                                        </dl>
                                    </section>
                                </aside>
                            </div>
                        </>
                    ) : (
                        <h1 className="mt-6 text-xl font-bold">Application not found</h1>
                    )}
                </main>
            </div>
        </div>
    );
}
