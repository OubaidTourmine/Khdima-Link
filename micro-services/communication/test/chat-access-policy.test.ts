import assert from "node:assert/strict";
import { test } from "node:test";
import { canAccessChat } from "../src/chat-access-policy.js";
import type {
    ChatAction,
    ChatActor,
    ApplicationChatContext,
} from "../src/chat-access-policy.js";

const application = {
    applicationId: 42,
    candidateId: 10,
    recruiterId: 20,
    status: "SHORTLISTED",
} satisfies ApplicationChatContext;

const participants = [
    { role: "CANDIDATE", userId: application.candidateId },
    { role: "RECRUITER", userId: application.recruiterId },
] as const;

const statusCases = [
    { status: "SUBMITTED", read: false, send: false },
    { status: "UNDER_REVIEW", read: false, send: false },
    { status: "SHORTLISTED", read: true, send: true },
    { status: "INTERVIEW", read: true, send: true },
    { status: "ACCEPTED", read: true, send: true },
    { status: "REJECTED", read: true, send: false },
] as const;

for (const { status, read, send } of statusCases) {
    const snapshot = { ...application, status };

    for (const { role, userId } of participants) {
        test(`${status} applies read and send permissions to the ${role}`, () => {
            const actor = { userId, role };

            assert.equal(canAccessChat(actor, snapshot, "READ"), read, "READ");
            assert.equal(canAccessChat(actor, snapshot, "SEND"), send, "SEND");
        });
    }

    test(`${status} denies an outsider`, () => {
        const outsider = { userId: 30, role: "CANDIDATE" } as const;

        assert.equal(canAccessChat(outsider, snapshot, "READ"), false, "READ");
        assert.equal(canAccessChat(outsider, snapshot, "SEND"), false, "SEND");
    });
}

const candidate = { userId: application.candidateId, role: "CANDIDATE" } as const;

const invalidSnapshots: Record<string, unknown> = {
    "missing application": undefined,
    "null application": null,
    "missing application ID": { ...application, applicationId: undefined },
    "missing candidate ID": { ...application, candidateId: undefined },
    "missing recruiter ID": { ...application, recruiterId: undefined },
    "missing status": { ...application, status: undefined },
    "unknown status": { ...application, status: "ARCHIVED" },
    "invalid application ID": { ...application, applicationId: 0 },
    "invalid recruiter ID": { ...application, recruiterId: "20" },
    "duplicate participant IDs": { ...application, recruiterId: application.candidateId },
};

for (const [description, input] of Object.entries(invalidSnapshots)) {
    test(`denies both actions for ${description}`, () => {
        const snapshot = input as ApplicationChatContext | null | undefined;

        assert.equal(canAccessChat(candidate, snapshot, "READ"), false, "READ");
        assert.equal(canAccessChat(candidate, snapshot, "SEND"), false, "SEND");
    });
}

test("denies missing or invalid actor identity", () => {
    const invalidActors: unknown[] = [undefined, null, {}, { userId: "10" }];

    for (const input of invalidActors) {
        const actor = input as ChatActor | null | undefined;

        assert.equal(canAccessChat(actor, application, "READ"), false, "READ");
        assert.equal(canAccessChat(actor, application, "SEND"), false, "SEND");
    }
});

test("denies unknown or missing actions for an authorized participant", () => {
    for (const input of ["DELETE", undefined]) {
        assert.equal(canAccessChat(candidate, application, input as ChatAction), false);
    }
});

test("matches the actor's role to the corresponding Hiring participant field", () => {
    assert.equal(canAccessChat({ role: "RECRUITER", userId: 10 }, application, "READ"), false);
    assert.equal(canAccessChat({ role: "CANDIDATE", userId: 20 }, application, "SEND"), false);
    assert.equal(canAccessChat({ role: "RECRUITER", userId: 20 }, { ...application, recruiterId: null }, "READ"), false);
});

test("UUID actors lose chat authorization at token expiration", () => {
    const candidateId = "550e8400-e29b-41d4-a716-446655440000";
    const recruiterId = "550e8400-e29b-41d4-a716-446655440001";
    const snapshot = { ...application, candidateId, recruiterId };
    const actor = { userId: candidateId, role: "CANDIDATE" } as const;
    const now = Math.floor(Date.now() / 1000);
    assert.equal(canAccessChat({ ...actor, expiresAt: now + 60 }, snapshot, "SEND"), true);
    assert.equal(canAccessChat({ ...actor, expiresAt: now }, snapshot, "SEND"), false);
    assert.equal(canAccessChat({ ...actor, expiresAt: now }, snapshot, "READ"), false);
    assert.equal(canAccessChat({ ...actor, expiresAt: now + 60 }, application, "READ"), false);
});
