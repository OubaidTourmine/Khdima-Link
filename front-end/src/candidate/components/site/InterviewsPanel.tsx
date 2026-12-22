import { useEffect, useState } from 'react';
import { navigate } from '../../../utils/navigation';
import type { Interview, InterviewStatus } from '../../types/interview';
import { useAuthenticatedApi } from '../../../hooks/useAuthenticatedApi';
import { InterviewTabs } from '../../../components/ui/InterviewTabs';
import { InterviewEmptyState } from '../../../components/ui/InterviewEmptyState';
import { InterviewCard } from '../../../components/ui/InterviewCard';
import {
    HIRING_BASE_URL,
    listCandidateInterviews,
} from '../../services/candidateInterviewsService';

export function InterviewsPanel() {
    const { request } = useAuthenticatedApi(HIRING_BASE_URL);
    const [activeTab, setActiveTab] = useState<InterviewStatus>('upcoming');
    const [counts, setCounts] = useState({ upcoming: 0, completed: 0 });
    const [interviews, setInterviews] = useState<Interview[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    function loadTab(tab: InterviewStatus) {
        if (tab === activeTab && error === null) return;
        setIsLoading(true);
        setError(null);
        if (tab === activeTab) {
            setReloadTick((value) => value + 1);
        } else {
            setActiveTab(tab);
        }
    }

    useEffect(() => {
        const controller = new AbortController();

        listCandidateInterviews(request, activeTab, controller.signal)
            .then((result) => {
                if (controller.signal.aborted) return;
                setCounts(result.counts);
                setInterviews(result.items);
                setIsLoading(false);
            })
            .catch((err: unknown) => {
                if (controller.signal.aborted) return;
                setError(err instanceof Error ? err.message : 'Could not load your interviews.');
                setIsLoading(false);
            });

        return () => controller.abort();
    }, [request, activeTab, reloadTick]);

    function handleViewDetails(id: string) {
        navigate(`/candidate/interviews/${encodeURIComponent(id)}`);
    }

    return (
        <div className="flex flex-col gap-6">
            <InterviewTabs
                activeTab={activeTab}
                upcomingCount={counts.upcoming}
                completedCount={counts.completed}
                onTabChange={loadTab}
            />

            {isLoading ? (
                <p role="status" className="rounded-2xl bg-white p-6 text-secondary shadow-sm">
                    Loading interviews…
                </p>
            ) : error ? (
                <div role="alert" className="rounded-2xl bg-white p-6 text-error shadow-sm">
                    <p>{error}</p>
                    <button
                        type="button"
                        onClick={() => loadTab(activeTab)}
                        className="mt-3 text-sm font-semibold underline"
                    >
                        Retry
                    </button>
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    {interviews.map((interview) => (
                        <InterviewCard
                            key={interview.id}
                            interview={{
                                ...interview,
                                displayName: interview.companyName,
                                initials: interview.companyInitial,
                            }}
                            onViewDetails={handleViewDetails}
                        />
                    ))}

                    {interviews.length === 0 && (
                        <InterviewEmptyState status={activeTab} />
                    )}
                </div>
            )}
        </div>
    );
}
