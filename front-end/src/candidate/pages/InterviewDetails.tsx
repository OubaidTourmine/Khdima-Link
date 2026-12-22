import { useEffect, useState } from 'react';
import { Sidebar } from '../../components/site/Sidebar';
import { Topbar } from '../../components/site/Topbar';
import { BackLink } from '../../components/ui/BackLink';
import { candidateNavigationItems } from '../data/navigations';
import { useAuthenticatedApi } from '../../hooks/useAuthenticatedApi';
import { InterviewSummary } from '../components/ui/InterviewSummary';
import { InterviewOverview } from '../components/ui/InterviewOverview';
import {
    getCandidateInterviewById,
    HIRING_BASE_URL,
} from '../services/candidateInterviewsService';
import type { Interview } from '../types/interview';

type InterviewDetailsProps = {
    interviewId: string;
};

type PageState =
    | { status: 'loading' }
    | { status: 'not-found' }
    | { status: 'error'; message: string }
    | { status: 'ready'; interview: Interview };

export function InterviewDetails({ interviewId }: InterviewDetailsProps) {
    const { request } = useAuthenticatedApi(HIRING_BASE_URL);
    const validId = /^\d+$/.test(interviewId);
    const [state, setState] = useState<PageState>(
        validId ? { status: 'loading' } : { status: 'not-found' },
    );
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!validId) return;

        const controller = new AbortController();

        getCandidateInterviewById(request, interviewId, controller.signal)
            .then((interview) => {
                if (controller.signal.aborted) return;
                setState({ status: 'ready', interview });
            })
            .catch((err: unknown) => {
                if (controller.signal.aborted) return;
                const message = err instanceof Error ? err.message : 'Could not load interview details.';
                if (message.toLowerCase().includes('not found')) {
                    setState({ status: 'not-found' });
                } else {
                    setState({ status: 'error', message });
                }
            });

        return () => controller.abort();
    }, [request, interviewId, validId, reloadTick]);

    return (
        <div className="flex min-h-screen bg-surface font-body-md text-on-surface">
            <Sidebar
                items={candidateNavigationItems}
                activePath="/candidate/interviews"
                navigationLabel="Candidate navigation"
            />

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar
                    pageTitle="Interview Details"
                    workspaceTitle="Candidate Workspace"
                />

                <main className="min-w-0 flex-1 p-4 sm:p-8">
                    <div className="flex w-full flex-col gap-6">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <BackLink href="/candidate/interviews">Back to My Interviews</BackLink>
                            {state.status === 'ready' && state.interview.applicationId && (
                                <a
                                    href={`/candidate/applications/${state.interview.applicationId}`}
                                    className="text-sm font-semibold text-secondary underline hover:text-on-surface"
                                >
                                    View Application
                                </a>
                            )}
                        </div>

                        {state.status === 'loading' ? (
                            <p role="status" className="rounded-2xl bg-white p-6 text-secondary shadow-sm">
                                Loading interview details…
                            </p>
                        ) : state.status === 'error' ? (
                            <div role="alert" className="rounded-2xl bg-white p-6 text-error shadow-sm">
                                <p>{state.message}</p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setState({ status: 'loading' });
                                        setReloadTick((value) => value + 1);
                                    }}
                                    className="mt-3 text-sm font-semibold underline"
                                >
                                    Retry
                                </button>
                            </div>
                        ) : state.status === 'not-found' ? (
                            <p role="status" className="rounded-2xl bg-white p-6 text-secondary shadow-sm">
                                Interview not found.
                            </p>
                        ) : (
                            <>
                                <InterviewSummary interview={state.interview} />
                                <InterviewOverview interview={state.interview} />
                            </>
                        )}
                    </div>
                </main>
            </div>
        </div>
    );
}
