import type { Interview } from '../../types/interview';

type InterviewSummaryProps = {
    interview: Interview;
};

export function InterviewSummary({
    interview,
}: InterviewSummaryProps) {
    const isUpcoming = interview.status === 'upcoming';

    const statusClasses = isUpcoming
        ? 'bg-primary-container text-on-primary-fixed-variant'
        : 'bg-secondary-container text-on-secondary-container';

    return (
        <header className="flex items-start gap-4 rounded-2xl bg-surface-container-low p-5 shadow-sm sm:items-center sm:gap-5 sm:px-8 sm:py-6">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-inverse-surface text-xl font-extrabold text-white shadow-sm sm:h-16 sm:w-16 sm:rounded-2xl sm:text-2xl">
                {interview.companyInitial}
            </div>
        
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-bold uppercase tracking-wide text-tertiary">
                        {interview.companyName}
                    </span>

                    <span
                        aria-hidden="true"
                        className="h-1 w-1 shrink-0 rounded-full bg-outline-variant"
                    />

                    <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${statusClasses}`}
                    >
                        <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-current"
                        />

                        {isUpcoming ? 'Upcoming' : 'Completed'}
                    </span>
                </div>

                <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-on-surface sm:text-4xl">
                    {interview.jobTitle}
                </h1>
            </div>
        </header>
    );
}