import type { InterviewStatus } from '../../types/interview';
import { Icon } from './Icon';

type InterviewCardProps = {
    interview: {
        id: string;
        displayName: string;
        initials: string;
        jobTitle: string;
        startsAt: string;
        endsAt: string;
        status: InterviewStatus;
    };
    namePlacement?: 'below' | 'inline';
    variant?: 'candidate' | 'recruiter';
    onViewDetails?: (id: string) => void;
};

export function InterviewCard({
    interview,
    variant = 'candidate',
    namePlacement = 'below',
    onViewDetails,
}: InterviewCardProps) {
    const isUpcoming = interview.status === 'upcoming';

    const startDate = new Date(interview.startsAt);
    const endDate = new Date(interview.endsAt);

    const dateLabel = startDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    });

    const startTime = startDate.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
    });

    const endTime = endDate.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
    });

    const upcomingStatusClasses =
        variant === 'recruiter'
            ? 'bg-primary-container text-on-primary-fixed'
            : 'bg-tertiary-container text-on-tertiary-container';

    const statusClasses = isUpcoming
        ? upcomingStatusClasses
        : 'bg-secondary-container text-on-secondary-container';

    const buttonClasses = isUpcoming
        ? 'bg-primary-container hover:bg-primary-fixed-dim'
        : 'bg-surface-container hover:bg-surface-container-high';

    const avatarClasses =
        variant === 'recruiter' && !isUpcoming
            ? 'bg-secondary-container text-on-secondary-container'
            : 'bg-inverse-surface text-white';

    return (
        <article className="rounded-2xl bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:p-7">
            <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-bold ${avatarClasses}`}
                    >
                        {interview.initials}
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h2 className="break-words text-xl font-bold text-on-surface">
                                {interview.jobTitle}
                            </h2>

                            {namePlacement === 'inline' && (
                                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-on-surface">
                                    <span aria-hidden="true">•</span>
                                    <span className="break-words">
                                        {interview.displayName}
                                    </span>
                                </span>
                            )}

                            <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusClasses}`}
                            >
                                {variant === 'recruiter' && !isUpcoming && (
                                    <span aria-hidden="true" className="flex shrink-0">
                                        <Icon name="check_circle" className="text-[14px]" />
                                    </span>
                                )}

                                {isUpcoming ? 'Upcoming' : 'Completed'}
                            </span>

                        </div>

                        {namePlacement === 'below' && (
                            <p className="mt-1 text-sm text-secondary">
                                {interview.displayName}
                            </p>
                        )}

                        <div className="mt-3 grid grid-cols-1 gap-2 text-sm text-secondary xl:flex xl:flex-wrap xl:gap-x-5">
                            <div className="flex min-w-0 items-start gap-1.5">
                                <Icon
                                    name="calendar_today"
                                    className="mt-0.5 w-[18px] shrink-0 text-[18px]"
                                />
                                <span className="min-w-0 break-words">
                                    {dateLabel}
                                </span>
                            </div>

                            <div className="flex min-w-0 items-start gap-1.5">
                                <Icon
                                    name="schedule"
                                    className="mt-0.5 w-[18px] shrink-0 text-[18px]"
                                />
                                <span className="min-w-0 break-words">
                                    {startTime} – {endTime} (local time)
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <button
                    type="button"
                    disabled={!onViewDetails}
                    onClick={() => onViewDetails?.(interview.id)}
                    className={`inline-flex w-full shrink-0 items-center justify-center rounded-xl px-5 py-2.5 text-sm font-bold text-on-surface transition-colors sm:w-auto disabled:cursor-not-allowed disabled:opacity-50 ${buttonClasses}`}
                >
                    View Details
                </button>
            </div>
        </article>
    );
}