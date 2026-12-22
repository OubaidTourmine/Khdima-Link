import { AppError } from "../../utils/app-error.js";
import { findDisplayNames, findJobSummaries } from "../../clients/metadata-client.js";
import {
  APPLICATION_ACCEPTED_EVENT_TYPE,
  APPLICATION_ACCEPTED_ROUTING_KEY,
  APPLICATION_REJECTED_EVENT_TYPE,
  APPLICATION_REJECTED_ROUTING_KEY,
  INTERVIEW_SCHEDULED_EVENT_TYPE,
  INTERVIEW_SCHEDULED_ROUTING_KEY,
  INTERVIEW_UPDATED_EVENT_TYPE,
  INTERVIEW_UPDATED_ROUTING_KEY,
  buildDomainEvent,
} from "../../events/event-contracts.js";
import { syncApplicationChat } from "../../clients/communication-client.js";
import { publishDomainEvent } from "../../events/rabbitmq-publisher.js";
import { toLocalSchedule, toUtcSchedule } from "./interview-timezone.js";
import {
  toCandidateInterviewDetailDto,
  toInterviewListItemDto,
  toRecruiterApplicationInterviewDetailDto,
  toRecruiterInterviewListItemDto,
} from "./interview-mapper.js";
import {
  countRecruiterInterviewsByStatus,
  countCandidateInterviewsByStatus,
  createInterviewWithTransition,
  findInterviewWithApplicationById,
  findApplicationWithInterviewById,
  findCandidateInterviewById,
  findCandidateInterviews,
  markInterviewCompleted,
  recordHiringDecision,
  findRecruiterInterviews,
  updateInterviewSchedule,
} from "./interview-repository.js";
import { assertCanManageApplication, getRecruiterAccessibleJobIds } from "./recruiter-access.js";
import {
  validateCreateInterviewInput,
  validateDecisionInput,
  validateResolvedSchedule,
  validateUpdateInterviewInput,
} from "./interview-validation.js";
import type {
  CandidateInterviewDetailDto,
  InterviewFormatValue,
  InterviewListItemDto,
  InterviewListResponseDto,
  RecruiterApplicationInterviewDetailDto,
  RecruiterInterviewListItemDto,
  SupportedTimezone,
} from "./interview-types.js";

function scheduledAtWithOffset(startsAt: Date, timezone: SupportedTimezone): string {
  const local = toLocalSchedule(startsAt, 1, timezone);
  const localAsUtc = Date.parse(`${local.date}T${local.startTime}:00.000Z`);
  const offsetMinutes = Math.round((localAsUtc - startsAt.getTime()) / 60_000);
  if (offsetMinutes === 0) return `${local.date}T${local.startTime}:00.000Z`;
  const sign = offsetMinutes < 0 ? "-" : "+";
  const absoluteOffset = Math.abs(offsetMinutes);
  const hours = Math.floor(absoluteOffset / 60).toString().padStart(2, "0");
  const minutes = (absoluteOffset % 60).toString().padStart(2, "0");
  return `${local.date}T${local.startTime}:00.000${sign}${hours}:${minutes}`;
}

async function publishBestEffort(routingKey: string, event: unknown): Promise<void> {
  try {
    await publishDomainEvent(routingKey, event);
  } catch (error) {
    // Keep an already committed Hiring mutation successful if a publisher implementation rejects.
    console.error("Failed to publish HireFlow domain event:", error);
  }
}

interface EnrichableApplication {
  jobId?: number | null;
  candidateUserId?: string | null;
  jobTitle: string | null;
  companyName: string | null;
  candidateName: string | null;
}

async function enrichApplications<T extends EnrichableApplication>(applications: T[]): Promise<T[]> {
  if (applications.length === 0) return applications;

  const missingUserIds = applications
    .filter((app) => !app.candidateName?.trim() && typeof app.candidateUserId === "string")
    .map((app) => app.candidateUserId as string);
  const missingJobIds = applications
    .filter((app) => (!app.jobTitle?.trim() || !app.companyName?.trim()) && typeof app.jobId === "number")
    .map((app) => app.jobId as number);

  const [users, jobs] = await Promise.all([
    missingUserIds.length > 0 ? findDisplayNames(missingUserIds) : Promise.resolve(undefined),
    missingJobIds.length > 0 ? findJobSummaries(missingJobIds) : Promise.resolve(undefined),
  ]);

  if (!users && !jobs) return applications;

  return applications.map((app) => {
    const user = typeof app.candidateUserId === "string" ? users?.get(app.candidateUserId.toLowerCase()) : undefined;
    const resolvedName = user ? `${user.firstName} ${user.lastName}`.trim() : undefined;
    const job = typeof app.jobId === "number" ? jobs?.get(app.jobId) : undefined;
    return {
      ...app,
      candidateName: app.candidateName?.trim() || resolvedName || app.candidateName,
      jobTitle: app.jobTitle?.trim() || job?.title || app.jobTitle,
      companyName: app.companyName?.trim() || job?.companyName || app.companyName,
    };
  });
}

async function enrichInterviewRows<T extends { application: EnrichableApplication }>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  const enrichedApps = await enrichApplications(rows.map((row) => row.application));
  return rows.map((row, index) => ({ ...row, application: enrichedApps[index]! }));
}

export async function listCandidateInterviews(
  candidateId: string,
  tab: "upcoming" | "completed",
): Promise<InterviewListResponseDto<InterviewListItemDto>> {
  const status = tab === "upcoming" ? "SCHEDULED" : "COMPLETED";
  const [counts, rows] = await Promise.all([
    countCandidateInterviewsByStatus(candidateId),
    findCandidateInterviews(candidateId, status),
  ]);
  const enriched = await enrichInterviewRows(rows);
  return { counts, items: enriched.map(toInterviewListItemDto) };
}

export async function getCandidateInterviewDetail(
  interviewId: number,
  candidateId: string,
): Promise<CandidateInterviewDetailDto> {
  const record = await findCandidateInterviewById(interviewId, candidateId);
  if (!record) throw new AppError(404, "Interview not found");
  const [enriched] = await enrichInterviewRows([record]);
  return toCandidateInterviewDetailDto(enriched!);
}

export async function listRecruiterInterviews(
  recruiterId: string,
  tab: "upcoming" | "completed",
): Promise<InterviewListResponseDto<RecruiterInterviewListItemDto>> {
  const allowedJobIds = await getRecruiterAccessibleJobIds(recruiterId);
  if (allowedJobIds.length === 0) {
    return { counts: { upcoming: 0, completed: 0 }, items: [] };
  }
  const status = tab === "upcoming" ? "SCHEDULED" : "COMPLETED";
  const [counts, rows] = await Promise.all([
    countRecruiterInterviewsByStatus(allowedJobIds, recruiterId),
    findRecruiterInterviews(status, allowedJobIds, recruiterId),
  ]);
  const enriched = await enrichInterviewRows(rows);
  return { counts, items: enriched.map(toRecruiterInterviewListItemDto) };
}

export async function getRecruiterApplicationInterviewDetail(
  applicationId: number,
  recruiterId: string,
): Promise<RecruiterApplicationInterviewDetailDto> {
  const app = await findApplicationWithInterviewById(applicationId);
  if (!app) throw new AppError(404, "Application not found");
  await assertCanManageApplication(recruiterId, { id: app.id, jobId: app.jobId });
  const [enriched] = await enrichApplications([app]);
  return toRecruiterApplicationInterviewDetailDto(enriched!);
}

export async function getRecruiterInterviewDetailById(
  interviewId: number,
  recruiterId: string,
): Promise<RecruiterApplicationInterviewDetailDto> {
  const existing = await findInterviewWithApplicationById(interviewId);
  if (!existing) throw new AppError(404, "Interview not found");
  await assertCanManageApplication(recruiterId, {
    id: existing.application.id,
    jobId: existing.application.jobId,
  });
  const [enriched] = await enrichApplications([{ ...existing.application, interview: existing }]);
  return toRecruiterApplicationInterviewDetailDto(enriched!);
}

export async function scheduleInterview(rawBody: unknown, recruiterId: string): Promise<CandidateInterviewDetailDto> {
  const input = validateCreateInterviewInput(rawBody);
  const { startsAt, timezone } = toUtcSchedule({
    date: input.date,
    time: input.time,
    timezone: input.timezone,
    durationMinutes: input.durationMinutes,
  });
  if (startsAt.getTime() <= Date.now()) throw new AppError(400, "Interview start time must be in the future");

  const app = await findApplicationWithInterviewById(input.applicationId);
  if (!app) throw new AppError(404, "Application not found");
  await assertCanManageApplication(recruiterId, { id: app.id, jobId: app.jobId });
  if (app.interview) throw new AppError(409, "An interview is already scheduled for this application");
  if (app.status !== "SHORTLISTED" && app.status !== "INTERVIEW") {
    throw new AppError(409, "Cannot schedule an interview for an application in its current status");
  }

  const created = await createInterviewWithTransition({
    applicationId: app.id,
    recruiterId,
    previousStatus: app.status,
    startsAt,
    durationMinutes: input.durationMinutes,
    timezone,
    format: input.format,
    meetingUrl: input.meetingUrl,
    location: input.location,
  });
  const eventLocation = input.format === "VIDEO" ? input.meetingUrl : input.location;
  const scheduledPayload = {
    applicationId: String(app.id),
    interviewId: String(created.id),
    jobTitle: app.jobTitle ?? "Job",
    companyName: app.companyName ?? "Company",
    candidateUserId: app.candidateUserId,
    scheduledAt: scheduledAtWithOffset(startsAt, timezone),
    ...(eventLocation ? { location: eventLocation } : {}),
  };
  if (app.candidateUserId) await publishBestEffort(
    INTERVIEW_SCHEDULED_ROUTING_KEY,
    buildDomainEvent(INTERVIEW_SCHEDULED_EVENT_TYPE, scheduledPayload),
  );
  return toCandidateInterviewDetailDto(created);
}

export async function updateInterview(
  interviewId: number,
  rawBody: unknown,
  recruiterId: string,
): Promise<CandidateInterviewDetailDto> {
  const patch = validateUpdateInterviewInput(rawBody);
  const existing = await findInterviewWithApplicationById(interviewId);
  if (!existing) throw new AppError(404, "Interview not found");
  await assertCanManageApplication(recruiterId, {
    id: existing.application.id,
    jobId: existing.application.jobId,
  });
  if (existing.status !== "SCHEDULED") throw new AppError(409, "Only scheduled interviews can be edited");

  const existingTimezone = existing.timezone as SupportedTimezone;
  const existingLocal = toLocalSchedule(existing.startsAt, existing.durationMinutes, existingTimezone);
  const date = patch.date ?? existingLocal.date;
  const time = patch.time ?? existingLocal.startTime;
  const timezone = patch.timezone ?? existingTimezone;
  const durationMinutes = patch.durationMinutes ?? existing.durationMinutes;
  const format = patch.format ?? existing.format as InterviewFormatValue;
  const resolvedSchedule = toUtcSchedule({ date, time, timezone, durationMinutes });
  if (resolvedSchedule.startsAt.getTime() <= Date.now()) {
    throw new AppError(400, "Interview start time must be in the future");
  }
  const resolvedFormat = validateResolvedSchedule({
    format,
    meetingUrl: patch.meetingUrl !== undefined ? patch.meetingUrl : existing.meetingUrl,
    location: patch.location !== undefined ? patch.location : existing.location,
  });

  const updated = await updateInterviewSchedule(interviewId, {
    startsAt: resolvedSchedule.startsAt,
    durationMinutes,
    timezone: resolvedSchedule.timezone,
    ...resolvedFormat,
  });
  const previousLocation = existing.format === "VIDEO" ? existing.meetingUrl : existing.location;
  const updatedLocation = updated.format === "VIDEO" ? updated.meetingUrl : updated.location;
  const scheduleChanged = existing.startsAt.getTime() !== updated.startsAt.getTime();
  const locationChanged = previousLocation !== updatedLocation;
  if (scheduleChanged || locationChanged) {
    const candidateUserId = updated.application.candidateUserId;
    if (candidateUserId) {
      await publishBestEffort(INTERVIEW_UPDATED_ROUTING_KEY, buildDomainEvent(INTERVIEW_UPDATED_EVENT_TYPE, {
        applicationId: String(updated.application.id),
        interviewId: String(updated.id),
        jobTitle: updated.application.jobTitle ?? "Job",
        companyName: updated.application.companyName ?? "Company",
        candidateUserId,
        scheduledAt: scheduledAtWithOffset(updated.startsAt, updated.timezone as SupportedTimezone),
        ...(updatedLocation ? { location: updatedLocation } : {}),
      }));
    }
  }
  return toCandidateInterviewDetailDto(updated);
}

export async function completeInterview(
  interviewId: number,
  recruiterId: string,
): Promise<CandidateInterviewDetailDto> {
  const existing = await findInterviewWithApplicationById(interviewId);
  if (!existing) throw new AppError(404, "Interview not found");
  await assertCanManageApplication(recruiterId, {
    id: existing.application.id,
    jobId: existing.application.jobId,
  });
  if (existing.status !== "SCHEDULED") throw new AppError(409, "Interview is already completed");
  const updated = await markInterviewCompleted(interviewId, new Date());
  return toCandidateInterviewDetailDto(updated);
}

export async function decideInterview(
  interviewId: number,
  rawBody: unknown,
  recruiterId: string,
): Promise<RecruiterApplicationInterviewDetailDto> {
  const { decision } = validateDecisionInput(rawBody);
  const existing = await findInterviewWithApplicationById(interviewId);
  if (!existing) throw new AppError(404, "Interview not found");
  await assertCanManageApplication(recruiterId, {
    id: existing.application.id,
    jobId: existing.application.jobId,
  });
  if (existing.status !== "COMPLETED") {
    throw new AppError(409, "Interview must be completed before recording a hiring decision");
  }
  if (existing.application.status !== "INTERVIEW") {
    throw new AppError(409, "A hiring decision has already been recorded for this application");
  }
  const updatedApp = await recordHiringDecision({
    applicationId: existing.application.id,
    decision,
    recruiterId,
    decidedAt: new Date(),
  });
  if (decision === "REJECTED") void syncApplicationChat(updatedApp.id);
  const eventType = decision === "ACCEPTED" ? APPLICATION_ACCEPTED_EVENT_TYPE : APPLICATION_REJECTED_EVENT_TYPE;
  const routingKey = decision === "ACCEPTED" ? APPLICATION_ACCEPTED_ROUTING_KEY : APPLICATION_REJECTED_ROUTING_KEY;
  if (updatedApp.candidateUserId) await publishBestEffort(routingKey, buildDomainEvent(eventType, {
    applicationId: String(updatedApp.id),
    jobTitle: updatedApp.jobTitle ?? "Job",
    companyName: updatedApp.companyName ?? "Company",
    candidateUserId: updatedApp.candidateUserId,
  }));
  return toRecruiterApplicationInterviewDetailDto(updatedApp);
}
