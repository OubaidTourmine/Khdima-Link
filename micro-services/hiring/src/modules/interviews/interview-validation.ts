import { AppError } from "../../utils/app-error.js";
import { normalizeTimezone } from "./interview-timezone.js";
import type { AllowedDurationMinutes, InterviewFormatValue } from "./interview-types.js";

const ALLOWED_DURATIONS = new Set<number>([30, 45, 60]);
const ALLOWED_FORMATS = new Set<string>(["VIDEO", "IN_PERSON"]);
type Body = Record<string, unknown>;

function asBody(value: unknown): Body {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new AppError(400, "Request body must be an object");
  return value as Body;
}

function readString(body: Body, field: string): string {
  if (typeof body[field] !== "string") throw new AppError(400, `Invalid ${field}`);
  return (body[field] as string).trim();
}

function readDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(400, "Invalid date");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month! - 1 || date.getUTCDate() !== day) throw new AppError(400, "Invalid date");
  return value;
}

function readTime(value: unknown): string {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new AppError(400, "Invalid time");
  return value;
}

function readDuration(value: unknown): AllowedDurationMinutes {
  const parsed = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof parsed !== "number" || !ALLOWED_DURATIONS.has(parsed)) throw new AppError(400, "Invalid durationMinutes");
  return parsed as AllowedDurationMinutes;
}

function readFormat(value: unknown): InterviewFormatValue {
  if (typeof value !== "string" || !ALLOWED_FORMATS.has(value)) throw new AppError(400, "Invalid format");
  return value as InterviewFormatValue;
}

function readMeetingUrl(value: unknown): string {
  if (typeof value !== "string") throw new AppError(400, "Invalid meetingUrl");
  const url = value.trim();
  if (!url || url.length > 2048) throw new AppError(400, "Invalid meetingUrl");
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("Unsupported protocol");
  } catch {
    throw new AppError(400, "Invalid meetingUrl");
  }
  return url;
}

function readLocation(value: unknown): string {
  if (typeof value !== "string") throw new AppError(400, "Invalid location");
  const location = value.trim();
  if (location.length < 1 || location.length > 255) throw new AppError(400, "Invalid location");
  return location;
}

export interface CreateInterviewInput {
  applicationId: number;
  date: string;
  time: string;
  timezone: ReturnType<typeof normalizeTimezone>;
  durationMinutes: AllowedDurationMinutes;
  format: InterviewFormatValue;
  meetingUrl: string | null;
  location: string | null;
}

export function validateCreateInterviewInput(body: unknown): CreateInterviewInput {
  const value = asBody(body);
  const applicationId = typeof value.applicationId === "string" && /^\d+$/.test(value.applicationId.trim())
    ? Number(value.applicationId.trim())
    : value.applicationId;
  if (typeof applicationId !== "number" || !Number.isSafeInteger(applicationId) || applicationId <= 0 || applicationId > 2_147_483_647) throw new AppError(400, "Invalid applicationId");
  const format = readFormat(value.format);
  return {
    applicationId,
    date: readDate(value.date),
    time: readTime(value.time),
    timezone: normalizeTimezone(readString(value, "timezone")),
    durationMinutes: readDuration(value.durationMinutes),
    format,
    meetingUrl: format === "VIDEO" ? readMeetingUrl(value.meetingUrl) : null,
    location: format === "IN_PERSON" ? readLocation(value.location) : null,
  };
}

export interface UpdateInterviewInput {
  date?: string;
  time?: string;
  timezone?: ReturnType<typeof normalizeTimezone>;
  durationMinutes?: AllowedDurationMinutes;
  format?: InterviewFormatValue;
  meetingUrl?: string;
  location?: string;
}

const UPDATE_FIELDS = new Set(["date", "time", "timezone", "durationMinutes", "format", "meetingUrl", "location"]);
export function validateUpdateInterviewInput(body: unknown): UpdateInterviewInput {
  const value = asBody(body);
  const keys = Object.keys(value);
  if (keys.length === 0) throw new AppError(400, "At least one update field is required");
  if (keys.some((key) => !UPDATE_FIELDS.has(key))) throw new AppError(400, "Unknown update field");
  const result: UpdateInterviewInput = {};
  for (const key of keys) {
    switch (key) {
      case "date": result.date = readDate(value.date); break;
      case "time": result.time = readTime(value.time); break;
      case "timezone": result.timezone = normalizeTimezone(readString(value, "timezone")); break;
      case "durationMinutes": result.durationMinutes = readDuration(value.durationMinutes); break;
      case "format": result.format = readFormat(value.format); break;
      case "meetingUrl": result.meetingUrl = readMeetingUrl(value.meetingUrl); break;
      case "location": result.location = readLocation(value.location); break;
    }
  }
  return result;
}

export function validateResolvedSchedule(input: { format: unknown; meetingUrl: unknown; location: unknown }): { format: InterviewFormatValue; meetingUrl: string | null; location: string | null } {
  const format = readFormat(input.format);
  return format === "VIDEO"
    ? { format, meetingUrl: readMeetingUrl(input.meetingUrl), location: null }
    : { format, meetingUrl: null, location: readLocation(input.location) };
}

export function validateDecisionInput(body: unknown): { decision: "ACCEPTED" | "REJECTED" } {
  const value = asBody(body);
  if (value.decision !== "ACCEPTED" && value.decision !== "REJECTED") throw new AppError(400, "Invalid decision");
  return { decision: value.decision };
}

export function validateStatusTab(queryValue: unknown): "upcoming" | "completed" {
  if (queryValue === undefined || queryValue === "") return "upcoming";
  if (typeof queryValue !== "string") throw new AppError(400, "Invalid status tab");
  const tab = queryValue.trim().toLowerCase();
  if (tab === "upcoming" || tab === "completed") return tab;
  throw new AppError(400, "Invalid status tab");
}

export function parsePositiveIntId(raw: string, label = "id"): number {
  if (!/^\d+$/.test(raw)) throw new AppError(400, `Invalid ${label}`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 2_147_483_647) throw new AppError(400, `Invalid ${label}`);
  return value;
}
