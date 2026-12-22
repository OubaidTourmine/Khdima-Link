import { Router } from "express";
import { requireMembershipEventService } from "../../middleware/internal-auth.js";
import { AppError } from "../../utils/app-error.js";
import { applyMembershipEnded } from "./assignment-repository.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readId(value: unknown) {
    if (typeof value !== "string" || !uuid.test(value)) throw new AppError(400, "Invalid membership event");
    return value.toLowerCase();
}

function readEvent(value: unknown) {
    const envelope = value as { id?: unknown; type?: unknown; payload?: Record<string, unknown> } | undefined;
    if (!envelope || envelope.type !== "MembershipEnded" || Object.keys(envelope).length !== 3 ||
        !envelope.payload || typeof envelope.payload !== "object" || Object.keys(envelope.payload).length !== 6) {
        throw new AppError(400, "Invalid membership event");
    }
    const { membershipId, companyId, identityUserId, actorUserId, role, departedAt } = envelope.payload;
    if (typeof companyId !== "number" || !Number.isInteger(companyId) || companyId < 1 || companyId > 2_147_483_647 ||
        (role !== "OWNER" && role !== "RECRUITER") ||
        typeof departedAt !== "string" || !Number.isFinite(Date.parse(departedAt)) ||
        new Date(departedAt).toISOString() !== departedAt) {
        throw new AppError(400, "Invalid membership event");
    }
    return { id: readId(envelope.id), payload: {
        membershipId: readId(membershipId), companyId, identityUserId: readId(identityUserId),
        actorUserId: readId(actorUserId), role, departedAt,
    } } satisfies Parameters<typeof applyMembershipEnded>[0];
}

export const membershipEventRouter = Router();
membershipEventRouter.post("/membership-events", requireMembershipEventService, async (req, res) => {
    await applyMembershipEnded(readEvent(req.body));
    res.sendStatus(204);
});
