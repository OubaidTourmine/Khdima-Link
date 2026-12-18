import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { findApplicationChatContext } from "../src/clients/hiring-client.js";
import { createHiringStub } from "./helpers/hiring-stub.js";

const hiring = createHiringStub();
const context = { applicationId: 2, candidateId: 10, recruiterId: 20, status: "SHORTLISTED" };

before(() => hiring.start());
after(() => hiring.close());

test("reads the current authenticated Hiring context, including a nullable recruiter", async () => {
    assert.deepEqual(await findApplicationChatContext(2), context);
    const rejected = { ...context, recruiterId: null, status: "REJECTED" };
    hiring.overrides.set(2, () => ({ body: rejected }));
    try {
        assert.deepEqual(await findApplicationChatContext(2), rejected);
    } finally {
        hiring.overrides.clear();
    }
});

test("reads UUID participants and rejects mixed identity fields", async () => {
    const candidateUserId = "550E8400-E29B-41D4-A716-446655440000";
    const recruiterUserId = "550e8400-e29b-41d4-a716-446655440001";
    const uuid = { applicationId: 2, candidateUserId, recruiterUserId, status: "SHORTLISTED" };
    hiring.overrides.set(2, () => ({ body: uuid }));
    try {
        assert.deepEqual(await findApplicationChatContext(2), {
            applicationId: 2, candidateId: candidateUserId.toLowerCase(), recruiterId: recruiterUserId, status: "SHORTLISTED",
        });
        hiring.overrides.set(2, () => ({ body: { ...uuid, recruiterUserId: null } }));
        assert.equal((await findApplicationChatContext(2))?.recruiterId, null);
        for (const body of [
            { ...uuid, candidateId: 10 }, { ...uuid, recruiterId: null },
            { ...uuid, recruiterUserId: 20 }, { ...uuid, recruiterUserId: undefined },
        ]) {
            hiring.overrides.set(2, () => ({ body }));
            assert.equal(await findApplicationChatContext(2), undefined);
        }
    } finally {
        hiring.overrides.clear();
    }
});

test("rejects malformed contexts, mismatched IDs, and unsupported applications", async () => {
    for (const body of [
        null, [], {},
        { ...context, applicationId: 3 },
        { ...context, applicationId: "2" },
        { ...context, candidateId: 0 },
        { ...context, candidateId: "10" },
        { ...context, candidateId: "550e8400-e29b-41d4-a716-446655440000" },
        { ...context, recruiterId: undefined },
        { ...context, recruiterId: 2_147_483_648 },
        { ...context, recruiterId: "20" },
        { ...context, status: "OPEN" },
    ]) {
        hiring.overrides.set(2, () => ({ body }));
        assert.equal(await findApplicationChatContext(2), undefined);
    }

    hiring.overrides.set(2, () => ({ status: 501, body: context }));
    assert.equal(await findApplicationChatContext(2), undefined);
    hiring.overrides.clear();
});

test("fails closed for wrong credentials and a stopped Hiring server", async () => {
    const token = process.env.HIRING_INTERNAL_TOKEN;
    assert.ok(token);
    process.env.HIRING_INTERNAL_TOKEN = "incorrect";
    assert.equal(await findApplicationChatContext(2), undefined);

    process.env.HIRING_INTERNAL_TOKEN = token;
    await hiring.stop();
    assert.equal(await findApplicationChatContext(2), undefined);
});
