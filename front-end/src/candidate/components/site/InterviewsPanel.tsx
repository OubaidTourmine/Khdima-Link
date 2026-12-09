import { useState } from 'react';
import type { InterviewStatus } from '../../types/interview';
import { initialInterviews } from '../../data/interviews';
import { InterviewTabs } from '../../../components/ui/InterviewTabs';
import { InterviewEmptyState } from '../../../components/ui/InterviewEmptyState';
import { InterviewCard } from '../../../components/ui/InterviewCard';

export function InterviewsPanel() {
    const [activeTab, setActiveTab] = useState<InterviewStatus>('upcoming');

    const upcomingCount = initialInterviews.filter(
        (interview) => interview.status === 'upcoming',
    ).length;

    const completedCount = initialInterviews.filter(
        (interview) => interview.status === 'completed',
    ).length;

    const filteredInterviews = initialInterviews.filter(
        (interview) => interview.status === activeTab,
    );

    // navigation function
    function handleViewDetails(id: string) {
        window.location.assign(
            `/candidate/interviews/${encodeURIComponent(id)}`,
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <InterviewTabs
                activeTab={activeTab}
                upcomingCount={upcomingCount}
                completedCount={completedCount}
                onTabChange={setActiveTab}
            />

            <div className="flex flex-col gap-4">
                {filteredInterviews.map((interview) => (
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

                {filteredInterviews.length === 0 && (
                    <InterviewEmptyState status={activeTab} />
                )}
            </div>
        </div>
    );
}
