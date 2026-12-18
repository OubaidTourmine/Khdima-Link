import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import type { TestContext } from "node:test";
import express from "express";
import { SignJWT } from "jose";
import { createRequireCandidate } from "../src/middleware/candidate-auth.js";
import { errorHandler } from "../src/middleware/error-handler.js";
import { mockAuth } from "../src/middleware/mock-auth.js";

const identityKeys = generateKeyPairSync("ed25519");
const publicKey = identityKeys.publicKey.export({ format: "der", type: "spki" }).toString("base64");
const candidateId = randomUUID();

function signAccessToken(claims: Record<string, unknown> = {}, key = identityKeys.privateKey, type = "JWT") {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
        sub: candidateId, role: "CANDIDATE", iss: "hireflow-identity",
        jti: randomUUID(), iat: now, exp: now + 900,
        ...claims,
    }).setProtectedHeader({ alg: "EdDSA", typ: type }).sign(key);
}

async function startTestServer(t: TestContext, requireCandidate = createRequireCandidate(publicKey)) {
    const app = express();
    app.get("/candidate", requireCandidate, (_req, res) => res.json(res.locals.candidateAuth));
    app.get("/legacy", mockAuth, (_req, res) => res.json({ candidateId: res.locals.candidateId }));
    app.get("/chained", mockAuth, requireCandidate, (_req, res) => res.json(res.locals.candidateAuth));
    app.use(errorHandler);

    const server = app.listen(0, "127.0.0.1");
    t.after(() => new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    }));
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}`;
}

function candidateRequest(baseUrl: string, token: string, headers: Record<string, string> = {}) {
    return fetch(`${baseUrl}/candidate`, { headers: { ...headers, Authorization: `Bearer ${token}` } });
}

async function assertUnauthorized(response: Response) {
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("WWW-Authenticate"), "Bearer");
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
}

test("an Identity access token authenticates its signed candidate UUID", async t => {
    const previousKey = process.env.JWT_PUBLIC_KEY_B64;
    process.env.JWT_PUBLIC_KEY_B64 = publicKey;
    const requireCandidate = createRequireCandidate();
    if (previousKey === undefined) delete process.env.JWT_PUBLIC_KEY_B64;
    else process.env.JWT_PUBLIC_KEY_B64 = previousKey;

    const baseUrl = await startTestServer(t, requireCandidate);
    const response = await candidateRequest(baseUrl, await signAccessToken());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), { userId: candidateId, role: "CANDIDATE" });
});

test("missing or malformed Bearer tokens cannot authenticate", async t => {
    const baseUrl = await startTestServer(t);
    await assertUnauthorized(await fetch(`${baseUrl}/candidate`));
    for (const authorization of ["Basic abc", "Bearer", `Bearer ${candidateId}`, "Bearer bad.jwt.data"]) {
        await assertUnauthorized(await fetch(`${baseUrl}/candidate`, { headers: { Authorization: authorization } }));
    }
});

test("a token signed with an untrusted Ed25519 key is rejected", async t => {
    const baseUrl = await startTestServer(t);
    const otherKey = generateKeyPairSync("ed25519").privateKey;
    await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken({}, otherKey)));
});

test("a token with a different signing algorithm is rejected", async t => {
    const baseUrl = await startTestServer(t);
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({
        sub: candidateId, role: "CANDIDATE", iss: "hireflow-identity", jti: randomUUID(), iat: now, exp: now + 900,
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).sign(randomBytes(32));
    await assertUnauthorized(await candidateRequest(baseUrl, token));
});

test("expired access tokens are rejected", async t => {
    const baseUrl = await startTestServer(t);
    const past = Math.floor(Date.now() / 1000) - 60;
    await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken({ iat: past - 900, exp: past })));
});

test("an authenticated recruiter cannot become a candidate through headers", async t => {
    const baseUrl = await startTestServer(t);
    const response = await candidateRequest(baseUrl, await signAccessToken({ role: "RECRUITER" }), {
        "x-user-id": candidateId, "x-user-role": "CANDIDATE",
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Forbidden" });
});

test("identity headers are ignored with and without a valid access token", async t => {
    const baseUrl = await startTestServer(t);
    const headers = { "x-user-id": randomUUID(), "x-user-role": "RECRUITER" };
    const response = await candidateRequest(baseUrl, await signAccessToken(), headers);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { userId: candidateId, role: "CANDIDATE" });
    await assertUnauthorized(await fetch(`${baseUrl}/candidate`, {
        headers: { ...headers, "x-user-role": "CANDIDATE" },
    }));
});

test("malformed Identity subjects and missing access token claims are rejected", async t => {
    const baseUrl = await startTestServer(t);
    for (const claims of [{ sub: "not-a-uuid" }, { sub: 10 }, { role: undefined }, { exp: undefined },
        { iat: undefined }, { jti: undefined }]) {
        await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken(claims)));
    }
});

test("tokens with a foreign issuer or an explicit audience outside the current contract are rejected", async t => {
    const baseUrl = await startTestServer(t);
    await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken({ iss: "other-issuer" })));
    await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken({ aud: "other-service" })));
});

test("opaque refresh and MFA credentials and JWTs for another purpose are rejected", async t => {
    const baseUrl = await startTestServer(t);
    await assertUnauthorized(await candidateRequest(baseUrl, randomBytes(32).toString("base64url")));
    await assertUnauthorized(await fetch(`${baseUrl}/candidate`, {
        headers: { Cookie: `refresh_token=${randomBytes(32).toString("base64url")}` },
    }));
    await assertUnauthorized(await candidateRequest(baseUrl, await signAccessToken({}, identityKeys.privateKey, "mfa+jwt")));
});

test("missing, malformed, and wrong-algorithm verification keys fail closed", async t => {
    const wrongKey = generateKeyPairSync("x25519").publicKey.export({ format: "der", type: "spki" }).toString("base64");
    const token = await signAccessToken();
    for (const key of ["", "malformed key", Buffer.from("invalid DER").toString("base64"), wrongKey]) {
        const baseUrl = await startTestServer(t, createRequireCandidate(key));
        const response = await candidateRequest(baseUrl, token);
        assert.equal(response.status, 503);
        assert.deepEqual(await response.json(), { error: "Candidate authentication unavailable" });
    }
});

test("development mock authentication cannot satisfy verified candidate authentication", async t => {
    const previousEnvironment = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    t.after(() => {
        if (previousEnvironment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = previousEnvironment;
    });
    const baseUrl = await startTestServer(t);
    const legacy = await fetch(`${baseUrl}/legacy`);
    assert.equal(legacy.status, 200);
    assert.deepEqual(await legacy.json(), { candidateId: 10 });
    const headers = { "x-user-id": candidateId, "x-user-role": "CANDIDATE" };
    await assertUnauthorized(await fetch(`${baseUrl}/candidate`, { headers }));
    await assertUnauthorized(await fetch(`${baseUrl}/chained`, { headers }));

    process.env.NODE_ENV = "production";
    assert.equal((await fetch(`${baseUrl}/legacy`, { headers })).status, 401);
});
