import type { AllowedInterviewDuration, SupportedInterviewTimezone } from '../services/recruiterInterviewsService';

export const interviewTimeZones: { value: SupportedInterviewTimezone; label: string }[] = [
    { value: 'GMT', label: 'GMT (UTC+0)' },
    { value: 'CET', label: 'CET (UTC+1)' },
    { value: 'EST', label: 'EST (UTC-5)' },
    { value: 'CST', label: 'CST (UTC-6)' },
    { value: 'PST', label: 'PST (UTC-8)' },
];

export const interviewDurations: AllowedInterviewDuration[] = [30, 45, 60];

const TIMEZONE_OFFSETS_MINUTES: Record<SupportedInterviewTimezone, number> = {
    PST: -480,
    CST: -360,
    EST: -300,
    GMT: 0,
    CET: 60,
};

export function toUtcStartInstant(
    date: string,
    time: string,
    timezone: SupportedInterviewTimezone,
): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        throw new Error('Please enter a valid date and time.');
    }
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const parsed = new Date(Date.UTC(year!, month! - 1, day!));
    if (
        parsed.getUTCFullYear() !== year
        || parsed.getUTCMonth() !== month! - 1
        || parsed.getUTCDate() !== day
    ) {
        throw new Error('Please enter a valid calendar date.');
    }
    const localTimestamp = Date.UTC(year!, month! - 1, day!, hour!, minute!);
    const offsetMinutes = TIMEZONE_OFFSETS_MINUTES[timezone];
    return new Date(localTimestamp - offsetMinutes * 60_000);
}

export function formatLocalInterviewDate(localDate: string): string {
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

export function formatLocalClock(hhmm: string): string {
    const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
    if (!match) return hhmm;
    const hours24 = Number(match[1]);
    const minutes = match[2];
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 || 12;
    return `${hours12}:${minutes} ${period}`;
}

export function getInitials(name: string, fallback = 'C'): string {
    const initials = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('');
    return initials || fallback;
}

export function safeMeetingUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
    } catch {
        return false;
    }
}
