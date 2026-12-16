import assert from "node:assert/strict";
import process from "node:process";
import { afterEach, beforeEach, test } from "node:test";
import { resolveMockActor } from "../src/development-context-provider.js";

const originalNodeEnv = process.env.NODE_ENV;
const originalMockAuthEnabled = process.env.MOCK_AUTH_ENABLED;

function setMockEnvironment(nodeEnv: string | undefined, enabled: string | undefined) {
    if (nodeEnv === undefined) {
        delete process.env.NODE_ENV;
    } else {
        process.env.NODE_ENV = nodeEnv;
    }

    if (enabled === undefined) {
        delete process.env.MOCK_AUTH_ENABLED;
    } else {
        process.env.MOCK_AUTH_ENABLED = enabled;
    }
}

beforeEach(() => setMockEnvironment("development", "true"));
afterEach(() => setMockEnvironment(originalNodeEnv, originalMockAuthEnabled));

test("resolves the fixed candidate and recruiter credentials to distinct actors", () => {
    assert.deepEqual(resolveMockActor("mock-candidate"), { userId: 10, role: "CANDIDATE" });
    assert.deepEqual(resolveMockActor("mock-recruiter"), { userId: 20, role: "RECRUITER" });
});

test("rejects unknown credentials and client-supplied actor objects", () => {
    for (const credential of ["unknown", "", "__proto__", undefined, 20, { userId: 20, role: "RECRUITER" }]) {
        assert.equal(resolveMockActor(credential), undefined);
    }
});

test("changes to returned actors do not change the server-owned identities", () => {
    const actor = resolveMockActor("mock-candidate");
    assert.ok(actor);
    actor.userId = 99;
    assert.deepEqual(resolveMockActor("mock-candidate"), { userId: 10, role: "CANDIDATE" });
});

const disabledEnvironments = [
    { name: "both flags are absent", nodeEnv: undefined, enabled: undefined },
    { name: "NODE_ENV is absent", nodeEnv: undefined, enabled: "true" },
    { name: "the opt-in flag is absent", nodeEnv: "development", enabled: undefined },
    { name: "the opt-in flag is false", nodeEnv: "development", enabled: "false" },
    { name: "the opt-in flag is malformed", nodeEnv: "development", enabled: "TRUE" },
    { name: "NODE_ENV is production", nodeEnv: "production", enabled: "true" },
    { name: "NODE_ENV is test", nodeEnv: "test", enabled: "true" },
] as const;

for (const { name, nodeEnv, enabled } of disabledEnvironments) {
    test(`withholds development identities when ${name}`, () => {
        setMockEnvironment(nodeEnv, enabled);

        assert.equal(resolveMockActor("mock-candidate"), undefined);
        assert.equal(resolveMockActor("mock-recruiter"), undefined);
    });
}
