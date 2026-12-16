import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import type { InterviewFormat } from '../../../types/interview';
import type { InterviewSchedule } from '../../types/interviewDetails';
import type {
    AllowedInterviewDuration,
    SupportedInterviewTimezone,
    UpdateInterviewInput,
} from '../../services/recruiterInterviewsService';
import {
    interviewDurations,
    interviewTimeZones,
    safeMeetingUrl,
    toUtcStartInstant,
} from '../../utils/interviewSchedule';
import { Icon } from '../../../components/ui/Icon';

type Props = {
    candidateName: string;
    initialSchedule: InterviewSchedule | null;
    isSubmitting?: boolean;
    onSave: (input: UpdateInterviewInput) => Promise<void>;
    onCancel: () => void;
};

export function InterviewScheduleForm({
    candidateName,
    initialSchedule,
    isSubmitting = false,
    onSave,
    onCancel,
}: Props) {
    const id = useId();
    const initialZone: SupportedInterviewTimezone = initialSchedule?.timeZone ?? 'GMT';
    const [date, setDate] = useState(initialSchedule?.local?.date ?? '');
    const [time, setTime] = useState(initialSchedule?.local?.startTime ?? '');
    const [timeZone, setTimeZone] = useState<SupportedInterviewTimezone>(initialZone);
    const [duration, setDuration] = useState<AllowedInterviewDuration>(
        initialSchedule?.durationMinutes ?? 45,
    );
    const [format, setFormat] = useState<InterviewFormat>(initialSchedule?.format ?? 'video');
    const [meetingUrl, setMeetingUrl] = useState(initialSchedule?.meetingUrl ?? '');
    const [address, setAddress] = useState(initialSchedule?.address ?? '');
    const [error, setError] = useState('');

    const fieldClass = 'mt-2 w-full rounded-xl border border-outline-variant/50 bg-surface px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary-container disabled:opacity-60';

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (isSubmitting) return;
        setError('');

        try {
            const startsAt = toUtcStartInstant(date, time, timeZone);
            if (startsAt.getTime() <= Date.now()) {
                throw new Error('Please choose a future date and time.');
            }
            if (!interviewDurations.includes(duration)) {
                throw new Error('Duration must be 30, 45, or 60 minutes.');
            }
            if (format === 'video' && !safeMeetingUrl(meetingUrl.trim())) {
                throw new Error('Please enter a valid http or https meeting URL.');
            }
            if (format === 'in-person' && address.trim() === '') {
                throw new Error('Please enter the office address.');
            }

            await onSave({
                date,
                time,
                timezone: timeZone,
                durationMinutes: duration,
                format: format === 'video' ? 'VIDEO' : 'IN_PERSON',
                ...(format === 'video'
                    ? { meetingUrl: meetingUrl.trim() }
                    : { location: address.trim() }),
            });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save the interview schedule.');
        }
    }

    return (
        <form onSubmit={(event) => void handleSubmit(event)} className="rounded-2xl border border-outline-variant/30 bg-white p-5 sm:p-8">
            <div className="border-b border-outline-variant/20 pb-5">
                <h2 className="text-lg font-bold">{initialSchedule ? 'Edit Interview' : 'Schedule Interview'}</h2>
                <p className="mt-1 text-sm text-secondary">
                    Specify session details, time zone, and meeting format for {candidateName}.
                </p>
            </div>

            {error && (
                <p role="alert" className="mt-5 rounded-xl bg-error-container/40 p-3 text-sm text-error">
                    {error}
                </p>
            )}

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <label htmlFor={id + '-date'} className="text-sm font-semibold">
                    Interview Date
                    <input
                        id={id + '-date'}
                        type="date"
                        required
                        disabled={isSubmitting}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className={fieldClass}
                    />
                </label>

                <label htmlFor={id + '-time'} className="text-sm font-semibold">
                    Starting Time
                    <input
                        id={id + '-time'}
                        type="time"
                        required
                        disabled={isSubmitting}
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        className={fieldClass}
                    />
                </label>

                <label htmlFor={id + '-zone'} className="text-sm font-semibold">
                    Time Zone
                    <select
                        id={id + '-zone'}
                        disabled={isSubmitting}
                        value={timeZone}
                        onChange={(e) => setTimeZone(e.target.value as SupportedInterviewTimezone)}
                        className={fieldClass}
                    >
                        {interviewTimeZones.map((zone) => (
                            <option key={zone.value} value={zone.value}>
                                {zone.label}
                            </option>
                        ))}
                    </select>
                </label>

                <label htmlFor={id + '-duration'} className="text-sm font-semibold">
                    Duration
                    <select
                        id={id + '-duration'}
                        disabled={isSubmitting}
                        value={String(duration)}
                        onChange={(e) => setDuration(Number(e.target.value) as AllowedInterviewDuration)}
                        className={fieldClass}
                    >
                        {interviewDurations.map((value) => (
                            <option key={value} value={value}>
                                {value} minutes
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <fieldset className="mt-5" disabled={isSubmitting}>
                <legend className="mb-2 text-sm font-semibold">Interview Format</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                    {(['video', 'in-person'] as const).map((value) => (
                        <label
                            key={value}
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${
                                format === value
                                    ? 'border-primary bg-primary-container/20'
                                    : 'border-outline-variant/40 bg-surface'
                            }`}
                        >
                            <input
                                type="radio"
                                name={id + '-format'}
                                checked={format === value}
                                onChange={() => setFormat(value)}
                                className="accent-primary"
                            />
                            <Icon name={value === 'video' ? 'videocam' : 'business'} className="text-[18px]" />
                            {value === 'video' ? 'Video Call' : 'In Person'}
                        </label>
                    ))}
                </div>
            </fieldset>

            <div className="mt-5">
                {format === 'video' ? (
                    <label htmlFor={id + '-url'} className="text-sm font-semibold">
                        Meeting URL
                        <input
                            id={id + '-url'}
                            type="url"
                            required
                            disabled={isSubmitting}
                            maxLength={2000}
                            placeholder="https://meet.google.com/..."
                            value={meetingUrl}
                            onChange={(e) => setMeetingUrl(e.target.value)}
                            className={fieldClass}
                        />
                    </label>
                ) : (
                    <label htmlFor={id + '-address'} className="text-sm font-semibold">
                        Location / Office Address
                        <input
                            id={id + '-address'}
                            required
                            disabled={isSubmitting}
                            maxLength={255}
                            placeholder="Office address and room"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            className={fieldClass}
                        />
                    </label>
                )}
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-outline-variant/20 pt-5">
                <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={onCancel}
                    className="rounded-xl border border-outline-variant/50 px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                    Cancel
                </button>
                <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary-container px-5 py-2.5 text-sm font-bold hover:bg-primary-fixed-dim disabled:opacity-50"
                >
                    <Icon name="check" className="text-[18px]" />
                    {isSubmitting ? 'Saving…' : initialSchedule ? 'Save Changes' : 'Schedule Interview'}
                </button>
            </div>
        </form>
    );
}
