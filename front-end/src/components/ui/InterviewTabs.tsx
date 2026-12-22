import type { InterviewStatus } from '../../types/interview';

type InterviewTabsProps = {
    activeTab: InterviewStatus;
    upcomingCount: number;
    completedCount: number;
    onTabChange: (status: InterviewStatus) => void;
};

export function InterviewTabs({
    activeTab,
    upcomingCount,
    completedCount,
    onTabChange,
}: InterviewTabsProps) {
    const tabs: {
        value: InterviewStatus;
        label: string;
        count: number;
    }[] = [
        {
            value: 'upcoming',
            label: 'Upcoming',
            count: upcomingCount,
        },
        {
            value: 'completed',
            label: 'Completed',
            count: completedCount,
        },
    ];

    return (
        <div
            role="group"
            aria-label="Filter interviews by status"
            className="grid w-full grid-cols-2 gap-1.5 self-start rounded-xl bg-surface-container p-1.5 sm:inline-flex sm:w-auto"
        >
            {tabs.map((tab) => {
                const isActive = activeTab === tab.value;

                const activeClasses = isActive
                    ? 'bg-primary-container text-on-surface shadow-sm'
                    : 'text-secondary hover:text-on-surface';

                return (
                    <button
                        key={tab.value}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onTabChange(tab.value)}
                        className={`rounded-xl px-1 py-2.5 text-sm font-semibold transition-colors sm:px-5 ${activeClasses}`}
                    >
                        {tab.label} ({tab.count})
                    </button>
                );
            })}
        </div>
    );
}
