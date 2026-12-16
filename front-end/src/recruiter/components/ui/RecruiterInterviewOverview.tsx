import { useState } from 'react';
import type { InterviewSchedule } from '../../types/interviewDetails';
import {
    formatLocalClock,
    formatLocalInterviewDate,
    safeMeetingUrl,
} from '../../utils/interviewSchedule';
import { Icon } from '../../../components/ui/Icon';

export function InterviewDetailItem({ icon, label, value }: { icon: string; label: string; value: string }) {
    return (
        <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-container-low text-secondary">
                <Icon name={icon} className="text-[20px]" />
            </span>
            <div className="min-w-0">
                <dt className="text-xs font-semibold uppercase tracking-wide text-secondary">{label}</dt>
                <dd className="mt-1 break-words text-sm">{value}</dd>
            </div>
        </div>
    );
}

export function RecruiterInterviewOverview({
    candidateName,
    jobTitle,
    schedule,
    completed,
    onEdit,
}: {
    candidateName: string;
    jobTitle: string;
    schedule: InterviewSchedule;
    completed: boolean;
    onEdit?: () => void;
}) {
    const [copyMessage, setCopyMessage] = useState('');
    const start = new Date(schedule.startsAt);
    const dateLabel = schedule.local
        ? formatLocalInterviewDate(schedule.local.date)
        : start.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
        });

    const timeRangeLabel = schedule.local
        ? `${formatLocalClock(schedule.local.startTime)} – ${formatLocalClock(schedule.local.endTime)} (${schedule.timeZone})`
        : `${start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} – ${new Date(schedule.endsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} (${schedule.timeZone})`;

    const duration = schedule.durationMinutes
        ?? Math.round((Date.parse(schedule.endsAt) - start.getTime()) / 60000);

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(schedule.meetingUrl);
            setCopyMessage('Meeting link copied.');
        } catch {
            setCopyMessage('Could not copy. Please select and copy the link manually.');
        }
    }

    return (
        <section className="rounded-2xl border border-outline-variant/30 bg-white p-5 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-5">
                <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-lg font-bold">Interview Details</h2>
                    <span className="rounded-full bg-surface-container-low px-3 py-1 text-xs uppercase">
                        {duration} min session
                    </span>
                </div>
                {!completed && onEdit && (
                    <button
                        type="button"
                        onClick={onEdit}
                        className="inline-flex items-center gap-2 rounded-xl border border-outline-variant/50 px-4 py-2 text-sm hover:bg-surface"
                    >
                        <Icon name="edit_calendar" className="text-[18px]" />
                        Edit Details
                    </button>
                )}
            </div>

            <dl className="mt-6 grid gap-6 sm:grid-cols-2">
                <InterviewDetailItem icon="person" label="Candidate" value={candidateName} />
                <InterviewDetailItem icon="work_outline" label="Job" value={jobTitle} />
                <InterviewDetailItem icon="calendar_today" label="Date" value={dateLabel} />
                <InterviewDetailItem icon="schedule" label="Time & Time Zone" value={timeRangeLabel} />

                <div className="flex min-w-0 items-start gap-3 sm:col-span-2">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-container-low text-secondary">
                        <Icon name={schedule.format === 'video' ? 'videocam' : 'location_on'} className="text-[20px]" />
                    </span>
                    <div className="min-w-0">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-secondary">
                            {schedule.format === 'video' ? 'Meeting Link' : 'Office Location'}
                        </dt>
                        <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                            {schedule.format === 'video' ? (
                                safeMeetingUrl(schedule.meetingUrl) ? (
                                    <>
                                        <a
                                            href={schedule.meetingUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="break-all text-primary hover:underline"
                                        >
                                            {schedule.meetingUrl}
                                        </a>
                                        <button
                                            type="button"
                                            onClick={() => void copyLink()}
                                            className="inline-flex items-center gap-1 rounded-lg border border-outline-variant/40 px-2 py-1 text-xs"
                                        >
                                            <Icon name="content_copy" className="text-[14px]" />
                                            Copy
                                        </button>
                                    </>
                                ) : (
                                    'No valid meeting link.'
                                )
                            ) : (
                                <span className="break-words">{schedule.address}</span>
                            )}
                        </dd>
                        {copyMessage && (
                            <p role="status" className="mt-2 text-xs text-secondary">
                                {copyMessage}
                            </p>
                        )}
                    </div>
                </div>

                <InterviewDetailItem
                    icon="verified"
                    label="Status"
                    value={completed ? 'Completed' : 'Upcoming'}
                />
            </dl>
        </section>
    );
}
