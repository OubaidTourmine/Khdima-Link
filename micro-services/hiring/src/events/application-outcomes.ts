import type { Application } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import {
  APPLICATION_ACCEPTED_EVENT_TYPE, APPLICATION_ACCEPTED_ROUTING_KEY,
  APPLICATION_REJECTED_EVENT_TYPE, APPLICATION_REJECTED_ROUTING_KEY,
  APPLICATION_SHORTLISTED_EVENT_TYPE, APPLICATION_SHORTLISTED_ROUTING_KEY,
  buildDomainEvent,
} from "./event-contracts.js";
import { publishDomainEvent } from "./rabbitmq-publisher.js";

const outcomes = {
  SHORTLISTED: [APPLICATION_SHORTLISTED_EVENT_TYPE, APPLICATION_SHORTLISTED_ROUTING_KEY],
  ACCEPTED: [APPLICATION_ACCEPTED_EVENT_TYPE, APPLICATION_ACCEPTED_ROUTING_KEY],
  REJECTED: [APPLICATION_REJECTED_EVENT_TYPE, APPLICATION_REJECTED_ROUTING_KEY],
} as const;

export async function publishOutcome(
  application: Pick<Application, "id" | "candidateUserId" | "jobTitle" | "companyName">,
  status: keyof typeof outcomes,
  eventId: string | null,
  occurredAt = new Date(),
) {
  if (!application.candidateUserId || !eventId) return;
  const [type, key] = outcomes[status];
  const event = buildDomainEvent(type, {
    applicationId: String(application.id),
    candidateUserId: application.candidateUserId,
    jobTitle: application.jobTitle ?? "Job",
    companyName: application.companyName ?? "Company",
  });
  try {
    if (await publishDomainEvent(key, { ...event, eventId, occurredAt: occurredAt.toISOString() })) {
      await prisma.applicationStatusHistory.updateMany({
        where: { applicationId: application.id, pendingNotificationId: eventId },
        data: { pendingNotificationId: null },
      });
    }
  } catch (error) {
    console.error("Application notification pending retry", eventId, error);
  }
}

// The committed history row doubles as the outbox. Parallel retries share its event ID.
export function startOutcomeRetries() {
  if (!process.env.RABBITMQ_URL?.trim()) return () => {};
  let stopped = false;
  let timer: NodeJS.Timeout;
  async function poll() {
    try {
      const pending = await prisma.applicationStatusHistory.findMany({
        where: { pendingNotificationId: { not: null }, createdAt: { lt: new Date(Date.now() - 10000) } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50,
        select: {
          pendingNotificationId: true, toStatus: true, createdAt: true,
          application: { select: { id: true, candidateUserId: true, jobTitle: true, companyName: true } },
        },
      });
      for (const row of pending) {
        if (stopped) break;
        if (row.toStatus === "SHORTLISTED" || row.toStatus === "ACCEPTED" || row.toStatus === "REJECTED") {
          await publishOutcome(row.application, row.toStatus, row.pendingNotificationId, row.createdAt);
        }
      }
    } catch (error) {
      console.error("Application notification retry failed", error);
    }
    if (!stopped) timer = setTimeout(poll, 10000);
  }
  void poll();
  return () => { stopped = true; clearTimeout(timer); };
}
