import type { Interview } from '../../types/interview';
import { Icon } from '../../../components/ui/Icon';
import { InterviewInfoItem } from './InterviewInfoItem';
import { InterviewLocation } from './InterviewLocation';

type InterviewOverviewProps = {
    interview: Interview;
};

function formatLocalDate(localDate: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
    if (!match) return localDate;
    const utcNoon = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
    return utcNoon.toLocaleDateString('en-US', {
        timeZone: 'UTC',
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
    });
}

function formatLocalClock(hhmm: string): string {
    const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
    if (!match) return hhmm;
    const hours24 = Number(match[1]);
    const minutes = match[2];
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    return `${hours12}:${minutes} ${period}`;
}

export function InterviewOverview({ interview }: InterviewOverviewProps) {
    const startDate = new Date(interview.startsAt);
    const endDate = new Date(interview.endsAt);

    const dateLabel = interview.local
        ? formatLocalDate(interview.local.date)
        : startDate.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
        });

    const timeLabel = interview.local && interview.timezone
        ? `${formatLocalClock(interview.local.startTime)} – ${formatLocalClock(interview.local.endTime)} (${interview.timezone})`
        : `${startDate.toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
        })} – ${endDate.toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
        })} (local time)`;

    const durationMinutes = interview.durationMinutes
        ?? Math.round((endDate.getTime() - startDate.getTime()) / 60000);

    const isVideo = interview.format === 'video';
    const isUpcoming = interview.status === 'upcoming';

    return (
        <section
            aria-labelledby="interview-overview-title"
            className="flex flex-col gap-6 rounded-2xl bg-white p-5 shadow-sm sm:p-8"
        >
            <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tertiary-container text-on-tertiary-container">
                    <Icon name="calendar_month" className="text-[22px]" />
                </div>

                <div>
                    <h2
                        id="interview-overview-title"
                        className="text-xl font-bold text-on-surface"
                    >
                        Session Overview
                    </h2>

                    <p className="mt-1 text-sm text-secondary">
                        Appointment details · Read-only view
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6 rounded-xl bg-surface-container-low p-5 sm:p-6 md:grid-cols-2">
                <InterviewInfoItem
                    icon="event"
                    label="Date"
                    value={dateLabel}
                />

                <InterviewInfoItem
                    icon="schedule"
                    label="Time"
                    value={timeLabel}
                    description={`Duration: ${durationMinutes} minutes`}
                />

                <InterviewInfoItem
                    icon={isVideo ? 'laptop_mac' : 'apartment'}
                    label="Interview Type"
                    value={interview.typeLabel ?? (isVideo ? 'Technical Video Call' : 'In-Person Interview')}
                    description={
                        isVideo
                            ? 'Video session with the hiring team'
                            : 'On-site session with the hiring team'
                    }
                />

                <InterviewInfoItem
                    icon={isUpcoming ? 'event_available' : 'check_circle'}
                    label="Status"
                    value={isUpcoming ? 'Upcoming' : 'Completed'}
                    description={
                        isUpcoming
                            ? 'Scheduled interview'
                            : 'This interview session has concluded.'
                    }
                />
            </div>

            <InterviewLocation interview={interview} />
        </section>
    );
}
