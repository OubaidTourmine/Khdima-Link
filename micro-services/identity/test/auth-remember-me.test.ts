import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { hashPassword } from "../src/modules/auth/password";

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

const PASSWORD = "test-remember-me-password";
const DAY_MS = 86_400_000;
const ownedUserIds = new Set<string>();
let prisma: (typeof import("../src/db/prisma"))["prisma"];
let app: (typeof import("../src/app"))["app"];
let server: ReturnType<typeof app.listen> | undefined;
let baseUrl: string;
let shortTtlDays: number;
let longTtlDays: number;

function hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
}

async function createUser() {
    const id = randomUUID();
    const user = await prisma.user.create({
        data: {
            id,
            firstName: "Remember",
            lastName: "Me",
            email: `${id}@remember-me-test.invalid`,
            passwordHash: await hashPassword(PASSWORD),
            role: "CANDIDATE",
        },
    });
    ownedUserIds.add(id);
    return user;
}

async function request(path: string, method: "GET" | "POST", body?: unknown, cookie?: string) {
    const headers = new Headers();
    if (body !== undefined) headers.set("Content-Type", "application/json");
    if (cookie) headers.set("Cookie", cookie);
    return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        signal: AbortSignal.timeout(5_000),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

function setCookie(response: Response) {
    const cookie = response.headers.get("set-cookie");
    assert(cookie, "Expected a refresh cookie");
    return cookie;
}

function rawRefreshToken(cookie: string) {
    const match = /(?:^|,\s*)refresh_token=([^;]+)/.exec(cookie);
    assert(match, "Expected refresh_token in Set-Cookie");
    return match[1];
}

async function sessionForCookie(cookie: string) {
    return prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashToken(rawRefreshToken(cookie)) } });
}

async function login(email: string, rememberMe?: unknown) {
    return request("/auth/login", "POST", {
        email,
        password: PASSWORD,
        ...(rememberMe === undefined ? {} : { rememberMe }),
    });
}

before(async () => {
    ({ prisma } = await import("../src/db/prisma"));
    ({ app } = await import("../src/app"));
    const { env } = await import("../src/config/env");
    shortTtlDays = env.REFRESH_TTL_SHORT;
    longTtlDays = env.REFRESH_TTL_LONG;
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
}, { timeout: 20_000 });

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
}, { timeout: 20_000 });

test("login without rememberMe creates a short-lived session and a session cookie", async () => {
    const user = await createUser();
    const beforeLogin = Date.now();
    const response = await login(user.email);
    assert.equal(response.status, 200);
    const cookie = setCookie(response);
    assert.match(cookie, /Path=\/auth/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.doesNotMatch(cookie, /(?:Max-Age|Expires)=/i);

    const session = await sessionForCookie(cookie);
    assert.equal(session.rememberMe, false);
    const expectedExpiry = beforeLogin + shortTtlDays * DAY_MS;
    assert.ok(Math.abs(session.expiresAt.getTime() - expectedExpiry) < 5_000);
});

test("login with rememberMe true creates a long-lived session and persistent cookie", async () => {
    const user = await createUser();
    const beforeLogin = Date.now();
    const response = await login(user.email, true);
    assert.equal(response.status, 200);
    const cookie = setCookie(response);
    assert.match(cookie, new RegExp(`Max-Age=${longTtlDays * 86_400}`, "i"));
    assert.match(cookie, /Path=\/auth/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);

    const session = await sessionForCookie(cookie);
    assert.equal(session.rememberMe, true);
    const expectedExpiry = beforeLogin + longTtlDays * DAY_MS;
    assert.ok(Math.abs(session.expiresAt.getTime() - expectedExpiry) < 5_000);
});

test("login rejects non-boolean rememberMe values", async () => {
    const user = await createUser();
    for (const rememberMe of ["yes", 1]) {
        const response = await login(user.email, rememberMe);
        assert.equal(response.status, 400);
        assert.deepEqual(await response.json(), { error: "Invalid request body" });
    }
});

test("refresh rotation preserves remembered and session-only persistence", async () => {
    for (const rememberMe of [true, false]) {
        const user = await createUser();
        const initial = await login(user.email, rememberMe);
        assert.equal(initial.status, 200);
        const initialCookie = setCookie(initial);
        const initialToken = rawRefreshToken(initialCookie);

        const refreshed = await request("/auth/refresh", "POST", undefined, `refresh_token=${initialToken}`);
        assert.equal(refreshed.status, 200);
        const replacementCookie = setCookie(refreshed);
        assert.notEqual(rawRefreshToken(replacementCookie), initialToken);
        if (rememberMe) {
            assert.match(replacementCookie, new RegExp(`Max-Age=${longTtlDays * 86_400}`, "i"));
        } else {
            assert.doesNotMatch(replacementCookie, /(?:Max-Age|Expires)=/i);
        }

        const replacementSession = await sessionForCookie(replacementCookie);
        assert.equal(replacementSession.rememberMe, rememberMe);
        const expectedTtl = rememberMe ? longTtlDays : shortTtlDays;
        assert.ok(Math.abs(replacementSession.expiresAt.getTime() - (Date.now() + expectedTtl * DAY_MS)) < 5_000);
    }
});

test("legacy sessions use the database default and can still refresh", async () => {
    const user = await createUser();
    const token = randomUUID();
    const familyId = randomUUID();
    await prisma.refreshToken.create({
        data: {
            userId: user.id,
            tokenHash: hashToken(token),
            familyId,
            expiresAt: new Date(Date.now() + shortTtlDays * DAY_MS),
        },
    });

    const response = await request("/auth/refresh", "POST", undefined, `refresh_token=${token}`);
    assert.equal(response.status, 200);
    const cookie = setCookie(response);
    assert.doesNotMatch(cookie, /(?:Max-Age|Expires)=/i);
    const session = await sessionForCookie(cookie);
    assert.equal(session.rememberMe, false);
});

test("logout clears the refresh cookie at its original path", async () => {
    const user = await createUser();
    const response = await login(user.email, true);
    assert.equal(response.status, 200);
    const cookie = setCookie(response);
    const logout = await request("/auth/logout", "POST", undefined, `refresh_token=${rawRefreshToken(cookie)}`);
    assert.equal(logout.status, 204);
    const cleared = setCookie(logout);
    assert.match(cleared, /Path=\/auth/i);
    assert.match(cleared, /Expires=Thu, 01 Jan 1970/i);
    assert.match(cleared, /HttpOnly/i);
    assert.match(cleared, /SameSite=Strict/i);
});
