import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { SignJWT } from "jose";

const databaseUrl = process.env.IDENTITY_TEST_DATABASE_URL;
assert(databaseUrl, "Set IDENTITY_TEST_DATABASE_URL to a disposable, migrated Identity database");
let databaseName = "";
try {
    databaseName = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ""));
} catch {
    assert.fail("IDENTITY_TEST_DATABASE_URL must be a valid PostgreSQL URL whose database name contains 'test'");
}
assert(databaseName.toLowerCase().includes("test"), "Refusing to run Identity tests: database name must contain 'test'");
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = "test";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PRIVATE_KEY_B64 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

let prisma: (typeof import("../src/db/prisma"))["prisma"];
let app: (typeof import("../src/app"))["app"];
const ownedUserIds = new Set<string>();
let server: ReturnType<typeof app.listen> | undefined;
let baseUrl: string;
const testOptions = { timeout: 20_000 };

async function token(userId: string, role: "CANDIDATE" | "RECRUITER") {
    return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
        .setIssuer("hireflow-identity").setSubject(userId).setJti(randomUUID())
        .setIssuedAt().setExpirationTime("15m").sign(privateKey);
}

async function createUser(firstName = "Test", lastName = "Candidate", role: "CANDIDATE" | "RECRUITER" = "CANDIDATE") {
    const id = randomUUID();
    const user = await prisma.user.create({ data: {
        id, firstName, lastName, email: `${id}@profile-test.invalid`, role,
    } });
    ownedUserIds.add(id);
    return { user, token: await token(id, role) };
}

function request(path: string, method: "GET" | "PATCH" = "GET", authorization?: string, body?: unknown) {
    const headers = new Headers();
    if (authorization) headers.set("Authorization", `Bearer ${authorization}`);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(`${baseUrl}${path}`, {
        method, headers, signal: AbortSignal.timeout(5_000),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

async function profile(response: Response) {
    return (await response.json() as { profile: Record<string, unknown> }).profile;
}

before(async () => {
    ({ prisma } = await import("../src/db/prisma"));
    ({ app } = await import("../src/app"));
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
}, { timeout: 10_000 });

after(async () => {
    try {
        if (server?.listening) {
            server.closeAllConnections();
            await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
        }
    } finally {
        try {
            if (ownedUserIds.size && prisma) await prisma.user.deleteMany({ where: { id: { in: [...ownedUserIds] } } });
        } finally {
            await prisma?.$disconnect();
        }
    }
}, { timeout: 10_000 });

test("GET returns an empty candidate profile without creating its row", testOptions, async () => {
    const { user, token: bearer } = await createUser();
    const response = await request("/candidates/me", "GET", bearer);
    assert.equal(response.status, 200);
    assert.deepEqual(await profile(response), {
        userId: user.id, displayName: "Test Candidate", firstName: "Test", lastName: "Candidate", email: user.email,
        professionalTitle: null, phone: null, location: null, summary: null, updatedAt: null,
    });
    assert.equal(await prisma.candidateProfile.count({ where: { userId: user.id } }), 0);
});

test("PATCH persists all fields, partial updates preserve fields, and empty strings clear fields", testOptions, async () => {
    const { user, token: bearer } = await createUser();
    const first = await request("/candidates/me", "PATCH", bearer, {
        displayName: "Amina Zahra Example", professionalTitle: "Engineer", phone: "+212 6 12 34 56 78",
        location: "Rabat", summary: "Experienced candidate",
    });
    assert.equal(first.status, 200);
    const saved = await profile(first);
    assert.equal(saved.displayName, "Amina Zahra Example");
    assert.equal(saved.professionalTitle, "Engineer");
    assert.equal(saved.phone, "+212 6 12 34 56 78");
    assert.equal(saved.location, "Rabat");
    assert.equal(saved.summary, "Experienced candidate");
    const row = await prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id } });
    assert.equal(row.professionalTitle, "Engineer");
    const savedUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(savedUser.firstName, "Amina");
    assert.equal(savedUser.lastName, "Zahra Example");
    assert.equal(await prisma.candidateProfile.count({ where: { userId: user.id } }), 1);

    const phoneOnly = await request("/candidates/me", "PATCH", bearer, { phone: "+1 555" });
    assert.equal(phoneOnly.status, 200);
    const phoneProfile = await profile(phoneOnly);
    assert.equal(phoneProfile.phone, "+1 555");
    assert.equal(phoneProfile.professionalTitle, "Engineer");
    assert.equal(phoneProfile.location, "Rabat");
    assert.equal(phoneProfile.summary, "Experienced candidate");
    const clear = await request("/candidates/me", "PATCH", bearer, { summary: "" });
    assert.equal(clear.status, 200);
    assert.equal((await profile(clear)).summary, null);
});

test("unchanged multiword display names are preserved, changed names split at first space", testOptions, async () => {
    const { user, token: bearer } = await createUser("Mary Ann", "Smith");
    assert.equal((await profile(await request("/candidates/me", "GET", bearer))).displayName, "Mary Ann Smith");
    assert.equal((await request("/candidates/me", "PATCH", bearer, { displayName: "Mary Ann Smith", phone: "+212 6 12 34 56 78" })).status, 200);
    let stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(stored.firstName, "Mary Ann");
    assert.equal(stored.lastName, "Smith");
    assert.equal((await request("/candidates/me", "PATCH", bearer, { displayName: "Mary Ann Jones" })).status, 200);
    stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    assert.equal(stored.firstName, "Mary");
    assert.equal(stored.lastName, "Ann Jones");
});

test("invalid display names roll back profile fields; invalid phone and summary are rejected; email is ignored", testOptions, async () => {
    const { user, token: bearer } = await createUser();
    const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const badName = await request("/candidates/me", "PATCH", bearer, { displayName: "Single", phone: "+1 555 1234" });
    assert.equal(badName.status, 400);
    assert.deepEqual(await badName.json(), { error: "Display name must include a first and last name" });
    assert.equal(await prisma.candidateProfile.count({ where: { userId: user.id } }), 0);
    assert.deepEqual(await prisma.user.findUniqueOrThrow({ where: { id: user.id } }), before);
    assert.equal((await profile(await request("/candidates/me", "GET", bearer))).phone, null);
    for (const phone of ["abc", "---"]) {
        const response = await request("/candidates/me", "PATCH", bearer, { phone });
        assert.equal(response.status, 400);
    }
    assert.equal((await request("/candidates/me", "PATCH", bearer, { summary: "x".repeat(2001) })).status, 400);
    const ignored = await request("/candidates/me", "PATCH", bearer, { email: "hacker@example.com", location: "Casablanca" });
    assert.equal(ignored.status, 200);
    assert.equal((await profile(await request("/candidates/me", "GET", bearer))).email, user.email);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, user.email);
});

test("role and token checks hold, auth/me shape stays stable, and concurrent first patches upsert one row", testOptions, async () => {
    const candidate = await createUser();
    const recruiter = await createUser("Recruiter", "Profile", "RECRUITER");
    for (const method of ["GET", "PATCH"] as const) {
        const result = await request("/candidates/me", method, recruiter.token, method === "PATCH" ? { phone: "123" } : undefined);
        assert.equal(result.status, 403);
        assert.deepEqual(await result.json(), { error: "Insufficient permissions" });
        assert.equal((await request("/candidates/me", method)).status, 401);
        assert.equal((await request("/candidates/me", method, "garbage.token.value")).status, 401);
    }
    const authMe = await request("/auth/me", "GET", candidate.token);
    assert.equal(authMe.status, 200);
    const meBody = await authMe.json() as { user: Record<string, unknown> };
    assert.deepEqual(Object.keys(meBody), ["user"]);
    assert.deepEqual(Object.keys(meBody.user).sort(), ["email", "firstName", "id", "lastName", "role"]);
    assert.equal(meBody.user.id, candidate.user.id);
    assert.equal("candidateProfile" in meBody.user, false);

    const parallel = await Promise.all([
        request("/candidates/me", "PATCH", candidate.token, { professionalTitle: "Architect" }),
        request("/candidates/me", "PATCH", candidate.token, { location: "Casablanca" }),
    ]);
    assert.deepEqual(parallel.map(result => result.status), [200, 200]);
    assert.equal(await prisma.candidateProfile.count({ where: { userId: candidate.user.id } }), 1);
});

test("recruiter GET and PATCH work without company membership", testOptions, async () => {
    const { user, token: bearer } = await createUser("Test", "Recruiter", "RECRUITER");
    const path = "/recruiters/me";
    const initial = await request(path, "GET", bearer);
    assert.equal(initial.status, 200);
    assert.deepEqual(await profile(initial), {
        displayName: "Test Recruiter", professionalTitle: null, email: user.email, phone: null, location: null,
    });
    assert.equal(await prisma.recruiterProfile.count({ where: { userId: user.id } }), 0);

    const updated = await request(path, "PATCH", bearer, {
        displayName: "  Amina   Example ", professionalTitle: "Talent Lead", phone: "+212 6 12 34 56 78",
        location: "Rabat",
    });
    assert.equal(updated.status, 200);
    const expected = {
        displayName: "Amina Example", professionalTitle: "Talent Lead", email: user.email,
        phone: "+212 6 12 34 56 78", location: "Rabat",
    };
    assert.deepEqual(await profile(updated), expected);
    assert.deepEqual(await profile(await request(path, "GET", bearer)), expected);

    const cleared = await request(path, "PATCH", bearer, { phone: " " });
    assert.equal(cleared.status, 200);
    assert.deepEqual(await profile(cleared), { ...expected, phone: null });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).email, user.email);
    await prisma.user.delete({ where: { id: user.id } });
    assert.equal(await prisma.recruiterProfile.count({ where: { userId: user.id } }), 0);
});

test("recruiter profile rejects unauthorized access and invalid or read-only fields", testOptions, async () => {
    const recruiter = await createUser("Test", "Recruiter", "RECRUITER");
    const other = await createUser("Other", "Recruiter", "RECRUITER");
    const candidate = await createUser();
    const path = "/recruiters/me";
    for (const method of ["GET", "PATCH"] as const) {
        const body = method === "PATCH" ? { location: "Rabat" } : undefined;
        assert.equal((await request(path, method, undefined, body)).status, 401);
        assert.equal((await request(path, method, "garbage.token.value", body)).status, 401);
        assert.equal((await request(path, method, candidate.token, body)).status, 403);
    }

    for (const body of [
        {}, [], { phone: "invalid" }, { displayName: "Single" }, { location: 1 },
        { userId: other.user.id }, { role: "ADMIN" }, { companyId: 12 }, { membership: "OWNER" },
        { email: other.user.email }, { location: "Rabat", email: other.user.email },
    ]) {
        assert.equal((await request(path, "PATCH", recruiter.token, body)).status, 400, JSON.stringify(body));
    }
    assert.equal(await prisma.recruiterProfile.count({ where: { userId: { in: [recruiter.user.id, other.user.id] } } }), 0);
    await prisma.user.update({ where: { id: recruiter.user.id }, data: { status: "SUSPENDED" } });
    assert.equal((await request(path, "GET", recruiter.token)).status, 401);
    assert.equal((await request(path, "PATCH", recruiter.token, { location: "Rabat" })).status, 401);
});
