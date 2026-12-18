import { Icon } from './Icon';
import type { InterviewStatus } from '../../types/interview';

type InterviewEmptyStateProps = {
    status: InterviewStatus;
};

export function InterviewEmptyState({
    status,
}: InterviewEmptyStateProps) {
    const isUpcoming = status === 'upcoming';

    return (
        <div className="flex flex-col items-center rounded-2xl bg-white px-6 py-20 text-center shadow-sm">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-secondary">
                <Icon
                    name={isUpcoming ? 'event_busy' : 'history'}
                    className="text-[24px]"
                />
            </div>

            <h2 className="text-xl font-bold text-on-surface">
                {isUpcoming
                    ? 'No upcoming interviews'
                    : 'No completed interviews'}
            </h2>

            <p className="mt-1 max-w-sm text-sm text-secondary">
                {isUpcoming
                    ? 'Your scheduled interviews will appear here.'
                    : 'Your completed interviews will appear here.'}
            </p>
        </div>
    );
}