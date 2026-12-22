import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/app-error.js";
import type { InterviewFormatValue } from "./interview-types.js";
import type { InterviewStatusValue } from "./interview-types.js";

export async function countCandidateInterviewsByStatus(candidateId: string): Promise<{ upcoming: number; completed: number }> {
  const [upcoming, completed] = await Promise.all([
    prisma.interview.count({ where: { status: "SCHEDULED", application: { candidateUserId: candidateId } } }),
    prisma.interview.count({ where: { status: "COMPLETED", application: { candidateUserId: candidateId } } }),
  ]);
  return { upcoming, completed };
}

export async function findCandidateInterviews(candidateId: string, status: InterviewStatusValue) {
  return prisma.interview.findMany({
    where: { status, application: { candidateUserId: candidateId } },
    include: { application: { select: { jobId: true, candidateUserId: true, jobTitle: true, companyName: true, candidateName: true } } },
    orderBy: [{ startsAt: status === "SCHEDULED" ? "asc" : "desc" }, { id: "asc" }],
  });
}

export async function findCandidateInterviewById(interviewId: number, candidateId: string) {
  return prisma.interview.findFirst({
    where: { id: interviewId, application: { candidateUserId: candidateId } },
    include: { application: { select: { jobId: true, candidateUserId: true, jobTitle: true, companyName: true, candidateName: true } } },
  });
}

function recruiterApplicationFilter(allowedJobIds: number[], recruiterUserId: string) {
  return { application: { recruiterUserId, jobId: { in: allowedJobIds } } };
}

export async function countRecruiterInterviewsByStatus(
  allowedJobIds: number[], recruiterUserId: string,
): Promise<{ upcoming: number; completed: number }> {
  const applicationFilter = recruiterApplicationFilter(allowedJobIds, recruiterUserId);
  const [upcoming, completed] = await Promise.all([
    prisma.interview.count({ where: { status: "SCHEDULED", ...applicationFilter } }),
    prisma.interview.count({ where: { status: "COMPLETED", ...applicationFilter } }),
  ]);
  return { upcoming, completed };
}

export async function findRecruiterInterviews(
  status: InterviewStatusValue,
  allowedJobIds: number[], recruiterUserId: string,
) {
  return prisma.interview.findMany({
    where: { status, ...recruiterApplicationFilter(allowedJobIds, recruiterUserId) },
    include: { application: { select: { jobId: true, candidateUserId: true, jobTitle: true, companyName: true, candidateName: true } } },
    orderBy: [{ startsAt: status === "SCHEDULED" ? "asc" : "desc" }, { id: "asc" }],
  });
}

export async function findApplicationWithInterviewById(applicationId: number) {
  return prisma.application.findUnique({ where: { id: applicationId }, include: { interview: true } });
}

export interface CreateInterviewWithTransitionParams {
  applicationId: number;
  recruiterId: string;
  previousStatus: "SHORTLISTED" | "INTERVIEW";
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  format: InterviewFormatValue;
  meetingUrl: string | null;
  location: string | null;
}

export async function createInterviewWithTransition(params: CreateInterviewWithTransitionParams) {
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.interview.create({
        data: {
          applicationId: params.applicationId,
          status: "SCHEDULED",
          startsAt: params.startsAt,
          durationMinutes: params.durationMinutes,
          timezone: params.timezone,
          format: params.format,
          meetingUrl: params.meetingUrl,
          location: params.location,
          scheduledBy: params.recruiterId,
        },
        include: {
          application: {
            select: {
              id: true,
              candidateUserId: true,
              jobId: true,
              status: true,
              jobTitle: true,
              companyName: true,
              candidateName: true,
              candidateAvatarUrl: true,
            },
          },
        },
      });

      if (params.previousStatus !== "INTERVIEW") {
        await tx.application.update({
          where: { id: params.applicationId, status: params.previousStatus, recruiterUserId: params.recruiterId },
          data: { status: "INTERVIEW" },
        });
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: params.applicationId,
            fromStatus: params.previousStatus,
            toStatus: "INTERVIEW",
            changedBy: params.recruiterId,
            note: "Interview scheduled",
          },
        });
      }

      if (params.previousStatus === "INTERVIEW") return created;
      return tx.interview.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          application: {
            select: {
              id: true,
              candidateUserId: true,
              jobId: true,
              status: true,
              jobTitle: true,
              companyName: true,
              candidateName: true,
              candidateAvatarUrl: true,
            },
          },
        },
      });
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new AppError(409, "An interview is already scheduled for this application");
    }
    throw error;
  }
}

export async function findInterviewWithApplicationById(interviewId: number) {
  return prisma.interview.findUnique({ where: { id: interviewId }, include: { application: true } });
}

export interface UpdateInterviewScheduleData {
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  format: InterviewFormatValue;
  meetingUrl: string | null;
  location: string | null;
}

export async function updateInterviewSchedule(interviewId: number, data: UpdateInterviewScheduleData) {
  return prisma.interview.update({
    where: { id: interviewId },
    data,
    include: {
      application: {
        select: {
          id: true,
          candidateUserId: true,
          jobId: true,
          status: true,
          jobTitle: true,
          companyName: true,
          candidateName: true,
          candidateAvatarUrl: true,
        },
      },
    },
  });
}

export async function markInterviewCompleted(interviewId: number, completedAt: Date) {
  return prisma.interview.update({
    where: { id: interviewId },
    data: { status: "COMPLETED", completedAt },
    include: {
      application: {
        select: {
          id: true,
          candidateUserId: true,
          jobId: true,
          status: true,
          jobTitle: true,
          companyName: true,
          candidateName: true,
          candidateAvatarUrl: true,
        },
      },
    },
  });
}

export interface RecordHiringDecisionParams {
  applicationId: number;
  decision: "ACCEPTED" | "REJECTED";
  recruiterId: string;
  decidedAt: Date;
}

export async function recordHiringDecision(params: RecordHiringDecisionParams) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.application.update({
      where: { id: params.applicationId, status: "INTERVIEW", recruiterUserId: params.recruiterId },
      include: { interview: true },
      data: {
        status: params.decision,
        decidedAt: params.decidedAt,
        decidedBy: params.recruiterId,
      },
    });
    const pendingNotificationId = updated.candidateUserId ? randomUUID() : null;
    await tx.applicationStatusHistory.create({
      data: {
        pendingNotificationId,
        applicationId: params.applicationId,
        fromStatus: "INTERVIEW",
        toStatus: params.decision,
        changedBy: params.recruiterId,
        note: params.decision === "ACCEPTED" ? "Candidate accepted" : "Candidate rejected",
      },
    });
    return { ...updated, pendingNotificationId };
  });
}
