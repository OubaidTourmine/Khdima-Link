import { connect } from "amqplib";
import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

const requestTimeout = 3_000;
const pollInterval = 1_000;
const maxBackoff = 300_000;

type Destination = { url: URL; token: string };
type ClaimedEvent = { id: string; createdAt: Date; eventType: string; payload: Prisma.JsonValue; attemptCount: number };

async function publishNotification(url: string, event: ClaimedEvent) {
    const routingKey = event.eventType === "CompanyInvitationCreated"
        ? "company.invitation.created" : "company.member.removed";
    const connection = await connect(url, { timeout: requestTimeout });
    connection.on("error", () => console.error("Company notification connection failed"));
    try {
        const channel = await connection.createConfirmChannel();
        channel.on("error", () => console.error("Company notification channel failed"));
        let returned = false;
        channel.on("return", () => { returned = true; });
        await channel.assertExchange("hireflow.events", "topic", { durable: true });
        channel.publish("hireflow.events", routingKey, Buffer.from(JSON.stringify({
            eventId: event.id, type: event.eventType, version: 1,
            occurredAt: event.createdAt.toISOString(), payload: event.payload,
        })), { persistent: true, mandatory: true, contentType: "application/json" });
        await channel.waitForConfirms();
        if (returned) throw new Error("No notification queue bound");
    } finally {
        await connection.close().catch(() => {});
    }
}

export async function deliverNextMembershipEvent(destination: Destination | undefined, rabbitUrl?: string) {
    const claimToken = randomUUID();
    const [event] = await prisma.$queryRaw<ClaimedEvent[]>`
        WITH available AS (
            SELECT id FROM "MembershipOutbox"
            WHERE (("eventType" = 'MembershipEnded' AND ${!!destination})
                OR ("eventType" IN ('CompanyInvitationCreated', 'CompanyMemberRemoved') AND ${!!rabbitUrl}))
                AND "deliveredAt" IS NULL AND "nextAttemptAt" <= CURRENT_TIMESTAMP
                AND ("leaseUntil" IS NULL OR "leaseUntil" <= CURRENT_TIMESTAMP)
            ORDER BY "nextAttemptAt", "createdAt", id LIMIT 1
            FOR UPDATE SKIP LOCKED
        )
        UPDATE "MembershipOutbox" AS outbox
        SET "claimToken" = ${claimToken}::uuid, "leaseUntil" = CURRENT_TIMESTAMP + INTERVAL '15 seconds',
            "attemptCount" = "attemptCount" + 1
        FROM available WHERE outbox.id = available.id
        RETURNING outbox.id, outbox."createdAt", outbox."eventType", outbox.payload, outbox."attemptCount"
    `;
    if (!event) return false;

    let failure: string | null = null;
    try {
        if (event.eventType !== "MembershipEnded" && rabbitUrl) {
            await publishNotification(rabbitUrl, event);
        } else if (destination) {
            const response = await fetch(destination.url, {
                method: "POST",
                headers: { Authorization: `Bearer ${destination.token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ id: event.id, type: event.eventType, payload: event.payload }),
                redirect: "error",
                signal: AbortSignal.timeout(requestTimeout),
            });
            if (response.status !== 204) failure = `Hiring returned HTTP ${response.status}`;
            await response.body?.cancel().catch(() => {});
        } else {
            throw new Error("Missing outbox destination");
        }
    } catch {
        failure = event.eventType === "MembershipEnded"
            ? "Hiring is unreachable or the request timed out" : "Notification publish failed";
    }

    if (!failure) {
        await prisma.membershipOutbox.updateMany({
            where: { id: event.id, claimToken, deliveredAt: null },
            data: { deliveredAt: new Date(), claimToken: null, leaseUntil: null, lastError: null },
        });
    } else {
        const ceiling = Math.min(maxBackoff, pollInterval * 2 ** Math.min(event.attemptCount - 1, 9));
        const delayMs = Math.round(ceiling * (0.5 + Math.random() * 0.5));
        await prisma.$executeRaw`
            UPDATE "MembershipOutbox"
            SET "claimToken" = NULL, "leaseUntil" = NULL, "lastError" = ${failure},
                "nextAttemptAt" = CURRENT_TIMESTAMP + ${delayMs} * INTERVAL '1 millisecond'
            WHERE id = ${event.id}::uuid AND "claimToken" = ${claimToken}::uuid AND "deliveredAt" IS NULL
        `;
    }
    return true;
}

export function startMembershipOutbox() {
    const hiringEnabled = process.env.MEMBERSHIP_OUTBOX_ENABLED === "true";
    const rabbitUrl = process.env.RABBITMQ_URL?.trim();
    if (!hiringEnabled && !rabbitUrl) return async () => {};
    const baseUrl = process.env.HIRING_SERVICE_URL?.trim();
    const token = process.env.HIRING_MEMBERSHIP_EVENTS_TOKEN?.trim();
    if (hiringEnabled && (!baseUrl || !token)) throw new Error("Membership outbox requires HIRING_SERVICE_URL and HIRING_MEMBERSHIP_EVENTS_TOKEN");
    const destination = hiringEnabled && token ? { url: new URL("/internal/membership-events", baseUrl), token } : undefined;

    let stopping = false;
    let timer: NodeJS.Timeout | undefined;
    let running: Promise<void> | undefined;
    function poll() {
        running = (async () => {
            let deliveredOrRetried = false;
            try {
                deliveredOrRetried = await deliverNextMembershipEvent(destination, rabbitUrl);
            } catch {
                console.error("Membership outbox database operation failed");
            }
            if (!stopping) timer = setTimeout(poll, deliveredOrRetried ? 0 : pollInterval);
        })();
    }
    poll();
    return async () => {
        stopping = true;
        clearTimeout(timer);
        await running;
    };
}
