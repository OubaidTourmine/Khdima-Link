import { useState } from 'react';
import type { InterviewStatus } from '../../../types/interview';
import { initialRecruiterInterviews } from '../../data/interviews';
import { InterviewTabs } from '../../../components/ui/InterviewTabs';
import { InterviewCard } from '../../../components/ui/InterviewCard';
import { InterviewEmptyState } from '../../../components/ui/InterviewEmptyState';

export function RecruiterInterviewsPanel() {
    const [activeTab, setActiveTab] =
        useState<InterviewStatus>('upcoming');

    const upcomingCount = initialRecruiterInterviews.filter(
        (interview) => interview.status === 'upcoming',
    ).length;

    const completedCount = initialRecruiterInterviews.filter(
        (interview) => interview.status === 'completed',
    ).length;

    const filteredInterviews = initialRecruiterInterviews.filter(
        (interview) => interview.status === activeTab,
    );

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
                            displayName: interview.candidateName,
                            initials: interview.candidateInitials,
                        }}
                        namePlacement="inline"
                        variant="recruiter"
                    />
                ))}

                {filteredInterviews.length === 0 && (
                    <InterviewEmptyState status={activeTab} />
                )}
            </div>
        </div>
    );
}