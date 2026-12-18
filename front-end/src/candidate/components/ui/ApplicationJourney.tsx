import type { ApplicationRecord } from "../../types/application";
import { Icon } from "../../../components/ui/Icon";

interface ApplicationJourneyProps {
    application: ApplicationRecord;
}

const stages = [
    { status: 'Submitted', icon: 'description' },
    { status: 'Under Review', icon: 'hourglass_top' },
    { status: 'Shortlisted', icon: 'verified_user' },
    { status: 'Interview', icon: 'chat_bubble_outline' },
] as const;

export function ApplicationJourney({ application }: ApplicationJourneyProps) {
    const hasDecision = application.status === 'Accepted' || application.status === 'Rejected';
    const currentStage = stages.findIndex(stage => stage.status === application.status);
    const decisionEvent = hasDecision
        ? application.statusHistory.find((event) => event.status === application.status)
        : undefined;

    return (
        <section className="rounded-2xl border border-outline-variant/40 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-bold">Application Journey</h2>

            <ol className="mt-7">
                {stages.map(({ status: stage, icon }, index) => {
                    const event = application.statusHistory.find((entry) => entry.status === stage);
                    const isCurrent = application.status === stage;
                    const isComplete = Boolean(event) && !isCurrent;

                    return (
                        <li
                            key={stage}
                            aria-current={isCurrent ? 'step' : undefined}
                            className={`relative flex gap-4 pb-8 last:pb-0 before:absolute before:bottom-0 before:left-[17px] before:top-5 before:w-0.5 before:content-[''] last:before:hidden ${isComplete ? 'before:bg-inverse-surface/50' : 'before:bg-outline-variant/50'}`}
                        >
                            <span
                                aria-hidden="true"
                                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${isCurrent
                                    ? 'bg-primary-container text-on-primary-container ring-4 ring-primary-container/35'
                                    : isComplete
                                        ? 'bg-inverse-surface text-inverse-on-surface'
                                        : 'bg-surface-container text-secondary'
                                }`}
                            >
                                <Icon name={isComplete ? 'check' : icon} className="text-[19px]" />
                            </span>
                            <div className="min-w-0 flex-1 pt-1">
                                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className={`font-semibold ${isCurrent || isComplete ? '' : 'text-secondary'}`}>
                                            {stage}
                                        </h3>
                                        {isCurrent && (
                                            <span className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-semibold text-on-primary-container">
                                                In progress
                                            </span>
                                        )}
                                        {isComplete && <span className="sr-only">Complete</span>}
                                    </div>
                                    {event && (
                                        <time dateTime={event.date} className="text-sm text-secondary">
                                            {event.date}
                                        </time>
                                    )}
                                    {!event && !isCurrent && (
                                        <span className="text-sm italic text-secondary">
                                            {hasDecision || index < currentStage ? 'History unavailable' : 'Pending'}
                                        </span>
                                    )}
                                </div>
                                {event && (
                                    <p className={`mt-2 text-sm leading-relaxed text-secondary ${isCurrent ? 'rounded-lg bg-surface-container-low p-3' : ''}`}>
                                        {event.description}
                                    </p>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>

            <div className="mt-7 rounded-xl bg-surface-container-low p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">Final Decision</h3>
                    <span className="text-sm font-semibold">
                        {hasDecision ? application.status : 'Pending'}
                    </span>
                </div>
                {decisionEvent && (
                    <p className="mt-2 text-sm text-secondary">
                        {decisionEvent.description} · <time dateTime={decisionEvent.date}>{decisionEvent.date}</time>
                    </p>
                )}
            </div>
        </section>
    );
}
