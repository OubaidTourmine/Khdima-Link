import { AppError } from "../../utils/app-error.js";
import type { LocalInterviewTime, SupportedTimezone } from "./interview-types.js";

const OFFSETS: Record<SupportedTimezone, number> = {
  PST: -480,
  EST: -300,
  CST: -360,
  GMT: 0,
  CET: 60,
};
const TIMEZONES = new Set<string>(Object.keys(OFFSETS));
const MINUTE_MS = 60_000;

export function normalizeTimezone(input: string): SupportedTimezone {
  const token = input.trim().split(/\s+/, 1)[0]?.toUpperCase();
  if (!token || !TIMEZONES.has(token)) throw new AppError(400, "Invalid timezone");
  return token as SupportedTimezone;
}

function assertDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError(400, "Invalid date");
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month! - 1 || parsed.getUTCDate() !== day) {
    throw new AppError(400, "Invalid date");
  }
}

function assertTime(time: string): void {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new AppError(400, "Invalid time");
}

export function toUtcSchedule(input: {
  date: string;
  time: string;
  timezone: string;
  durationMinutes: number;
}): { startsAt: Date; endsAt: Date; timezone: SupportedTimezone } {
  assertDate(input.date);
  assertTime(input.time);
  const timezone = normalizeTimezone(input.timezone);
  if (!Number.isInteger(input.durationMinutes) || input.durationMinutes <= 0) {
    throw new AppError(400, "Invalid duration");
  }
  const [year, month, day] = input.date.split("-").map(Number);
  const [hour, minute] = input.time.split(":").map(Number);
  const localTimestamp = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  const startsAt = new Date(localTimestamp - OFFSETS[timezone] * MINUTE_MS);
  const endsAt = new Date(startsAt.getTime() + input.durationMinutes * MINUTE_MS);
  return { startsAt, endsAt, timezone };
}

function formatDate(date: Date): string {
  return `${date.getUTCFullYear().toString().padStart(4, "0")}-${(date.getUTCMonth() + 1).toString().padStart(2, "0")}-${date.getUTCDate().toString().padStart(2, "0")}`;
}

function formatTime(date: Date): string {
  return `${date.getUTCHours().toString().padStart(2, "0")}:${date.getUTCMinutes().toString().padStart(2, "0")}`;
}

export function toLocalSchedule(
  startsAt: Date,
  durationMinutes: number,
  timezone: SupportedTimezone,
): LocalInterviewTime {
  if (!Number.isFinite(startsAt.getTime())) throw new AppError(400, "Invalid start time");
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) throw new AppError(400, "Invalid duration");
  const offset = OFFSETS[timezone];
  if (offset === undefined) throw new AppError(400, "Invalid timezone");
  const localStart = new Date(startsAt.getTime() + offset * MINUTE_MS);
  const localEnd = new Date(localStart.getTime() + durationMinutes * MINUTE_MS);
  return { date: formatDate(localStart), startTime: formatTime(localStart), endTime: formatTime(localEnd) };
}
