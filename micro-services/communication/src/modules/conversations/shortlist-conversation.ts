import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { isValidId } from "../../chat-access-policy.js";
import { ChatAuthorizationUnavailable, lookupApplicationChatContext } from "../../clients/hiring-client.js";
import { createConversation } from "./conversation-repository.js";
import { hasMatchingParticipants } from "./conversation-service.js";

function digest(value: string) {
    return createHash("sha256").update(value).digest();
}

export const ensureShortlistConversation: RequestHandler = async (req, res) => {
    const token = process.env.HIRING_INTERNAL_TOKEN?.trim();
    if (!token || !timingSafeEqual(digest(req.get("Authorization") ?? ""), digest(`Bearer ${token}`))) {
        res.sendStatus(401);
        return;
    }

    const applicationId = Number(req.params.applicationId);
    if (!isValidId(applicationId)) {
        res.sendStatus(400);
        return;
    }

    // Resolve both participants from Hiring, never from client-supplied IDs.
    const application = await lookupApplicationChatContext(applicationId);
    if (application === undefined) throw new ChatAuthorizationUnavailable();
    if (application?.status === "REJECTED") {
        // Refresh permissions for open chats without creating a room after rejection.
        req.app.get("chatSocket")?.to(`conversation:${applicationId}`).emit("chat:permissions-changed");
        res.sendStatus(204);
        return;
    }
    if (!application || !["SHORTLISTED", "INTERVIEW", "ACCEPTED"].includes(application.status)
        || application.recruiterId === null || application.recruiterId === application.candidateId) {
        res.sendStatus(409);
        return;
    }

    const conversation = await createConversation({
        applicationId,
        candidateId: application.candidateId,
        recruiterId: application.recruiterId,
    });
    res.sendStatus(hasMatchingParticipants(conversation, application) ? 204 : 409);
};
