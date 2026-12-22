import { useEffect, useState } from 'react';
import { navigate } from '../../../utils/navigation';
import type { InterviewStatus } from '../../../types/interview';
import { useAuthenticatedApi } from '../../../hooks/useAuthenticatedApi';
import { InterviewTabs } from '../../../components/ui/InterviewTabs';
import { InterviewCard } from '../../../components/ui/InterviewCard';
import { InterviewEmptyState } from '../../../components/ui/InterviewEmptyState';
import {
    listRecruiterInterviews,
    RECRUITER_HIRING_URL,
    type RecruiterInterviewListItem,
} from '../../services/recruiterInterviewsService';
import { getInitials } from '../../utils/interviewSchedule';

export function RecruiterInterviewsPanel() {
    const { request } = useAuthenticatedApi(RECRUITER_HIRING_URL);
    const [activeTab, setActiveTab] = useState<InterviewStatus>('upcoming');
    const [counts, setCounts] = useState({ upcoming: 0, completed: 0 });
    const [items, setItems] = useState<RecruiterInterviewListItem[]>([]);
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

        listRecruiterInterviews(request, activeTab, controller.signal)
            .then((response) => {
                if (controller.signal.aborted) return;
                setCounts(response.counts);
                setItems(response.items);
                setIsLoading(false);
            })
            .catch((err: unknown) => {
                if (controller.signal.aborted) return;
                setError(err instanceof Error ? err.message : 'Could not load interviews.');
                setIsLoading(false);
            });

        return () => controller.abort();
    }, [request, activeTab, reloadTick]);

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
                    {items.map((item) => {
                        const candidateName = item.candidateName === 'Candidate'
                            ? `Applicant #${item.applicationId}`
                            : item.candidateName;
                        const status: InterviewStatus = item.status === 'SCHEDULED' ? 'upcoming' : 'completed';

                        return (
                            <InterviewCard
                                key={item.id}
                                interview={{
                                    id: String(item.id),
                                    displayName: candidateName,
                                    initials: getInitials(candidateName),
                                    jobTitle: item.jobTitle,
                                    startsAt: item.startsAt,
                                    endsAt: item.endsAt,
                                    status,
                                }}
                                namePlacement="inline"
                                variant="recruiter"
                                onViewDetails={(id) =>
                                    navigate(`/recruiter/interviews/${encodeURIComponent(id)}`)
                                }
                            />
                        );
                    })}

                    {items.length === 0 && <InterviewEmptyState status={activeTab} />}
                </div>
            )}
        </div>
    );
}
