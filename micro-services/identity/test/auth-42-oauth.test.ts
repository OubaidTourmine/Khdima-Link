import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, afterEach, before, test } from "node:test";
import { hashPassword } from "../src/modules/auth/password";
import type { FortytwoProfile } from "../src/modules/auth/fortytwo.client";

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
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "test-google-client-id";
process.env.TOTP_ENCRYPTION_KEY_B64 = "";
delete process.env.FORTYTWO_CLIENT_ID;
delete process.env.FORTYTWO_CLIENT_SECRET;
delete process.env.FORTYTWO_REDIRECT_URI;
delete process.env.FRONTEND_URL;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PRIVATE_KEY_B64 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");

const PASSWORD = "test-42-oauth-password";
const ownedUserIds = new Set<string>();
let prisma: (typeof import("../src/db/prisma"))["prisma"];
let app: (typeof import("../src/app"))["app"];
let fortytwoClient: (typeof import("../src/modules/auth/fortytwo.client"))["fortytwoClient"];
let originalFetchProfile: (typeof import("../src/modules/auth/fortytwo.client"))["fortytwoClient"]["fetchProfileForCode"];
let env: (typeof import("../src/config/env"))["env"];
let server: ReturnType<typeof app.listen> | undefined;
let baseUrl: string;

function hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
}

function allSetCookies(response: Response) {
    const headers = response.headers as Headers & { getSetCookie?: () => string[] };
    return headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
}

function stateCookie(response: Response) {
    const cookie = allSetCookies(response).find(value => /^oauth_state=/.test(value));
    assert(cookie, "Expected oauth_state cookie");
    return cookie;
}

function cookieValue(cookie: string, name: string) {
    const match = new RegExp(`(?:^|,\\s*)${name}=([^;]+)`).exec(cookie);
    assert(match, `Expected ${name} cookie`);
    return match[1];
}

function clearCookie(response: Response, name: string) {
    const cookie = allSetCookies(response).find(value => new RegExp(`^${name}=`).test(value));
    assert(cookie, `Expected ${name} clearing cookie`);
    return cookie;
}

function errorCode(response: Response) {
    const location = response.headers.get("location");
    assert(location, "Expected redirect location");
    return new URL(location).searchParams.get("error");
}

function stateRequestCookie(state: string, rememberMe = false) {
    return `oauth_state=${encodeURIComponent(JSON.stringify({ state, rememberMe }))}`;
}

async function get(path: string, cookie?: string) {
    return fetch(`${baseUrl}${path}`, {
        redirect: "manual",
        headers: cookie ? { Cookie: cookie } : undefined,
        signal: AbortSignal.timeout(5_000),
    });
}

async function post(path: string, body: unknown, cookie?: string) {
    return fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5_000),
    });
}

async function createUser(options: { email?: string; status?: "ACTIVE" | "SUSPENDED" } = {}) {
    const id = randomUUID();
    const user = await prisma.user.create({
        data: {
            id,
            firstName: "Existing",
            lastName: "User",
            email: options.email ?? `${id}@oauth-test.invalid`,
            passwordHash: await hashPassword(PASSWORD),
            role: "CANDIDATE",
            status: options.status ?? "ACTIVE",
        },
    });
    ownedUserIds.add(user.id);
    return user;
}

async function beginOAuth(rememberMe = false) {
    const response = await get(`/auth/42${rememberMe ? "?rememberMe=true" : ""}`);
    assert.equal(response.status, 302);
    const location = response.headers.get("location");
    assert(location);
    const state = new URL(location).searchParams.get("state");
    assert(state);
    return { response, state, cookie: stateCookie(response) };
}

function mockProfile(profile: FortytwoProfile) {
    fortytwoClient.fetchProfileForCode = async () => profile;
}

function mockFortytwoHttp(fetchImplementation: typeof fetch) {
    fortytwoClient.fetchProfileForCode = code => originalFetchProfile(code, fetchImplementation);
}

function restoreOAuthConfig() {
    env.FORTYTWO_CLIENT_ID = "test-42-client-id";
    env.FORTYTWO_CLIENT_SECRET = "test-42-client-secret";
    env.FORTYTWO_REDIRECT_URI = "https://hireflow.example/micro-services/identity/auth/42/callback";
    env.FRONTEND_URL = "https://hireflow.example";
}

async function completeOAuth(profile: FortytwoProfile, rememberMe = false) {
    mockProfile(profile);
    const begun = await beginOAuth(rememberMe);
    const response = await get(`/auth/42/callback?code=mock-code&state=${encodeURIComponent(begun.state)}`, begun.cookie);
    return { response, begun };
}

before(async () => {
    ({ prisma } = await import("../src/db/prisma"));
    ({ fortytwoClient } = await import("../src/modules/auth/fortytwo.client"));
    ({ env } = await import("../src/config/env"));
    originalFetchProfile = fortytwoClient.fetchProfileForCode;
    ({ app } = await import("../src/app"));
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
    restoreOAuthConfig();
}, { timeout: 20_000 });

afterEach(() => {
    fortytwoClient.fetchProfileForCode = originalFetchProfile;
    restoreOAuthConfig();
});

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

test("/auth/42 redirects with authorization parameters and a protected state cookie", async () => {
    const { response, state, cookie } = await beginOAuth(true);
    const location = new URL(response.headers.get("location")!);
    assert.equal(location.origin, "https://api.intra.42.fr");
    assert.equal(location.pathname, "/oauth/authorize");
    assert.equal(location.searchParams.get("client_id"), "test-42-client-id");
    assert.equal(location.searchParams.get("redirect_uri"), env.FORTYTWO_REDIRECT_URI);
    assert.equal(location.searchParams.get("response_type"), "code");
    assert.equal(location.searchParams.get("scope"), "public");
    assert.equal(location.searchParams.get("state"), state);
    assert.equal(Buffer.from(state, "hex").length, 32);

    const rawCookie = cookieValue(cookie, "oauth_state");
    const value = JSON.parse(decodeURIComponent(rawCookie)) as { state: string; rememberMe: boolean };
    assert.equal(value.state, state);
    assert.equal(value.rememberMe, true);
    assert.match(cookie, /Path=\/auth\/42/i);
    assert.match(cookie, /Max-Age=300/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.doesNotMatch(cookie, /Secure/i);
});

test("callback rejects missing cookie, missing state, and mismatched state and clears the cookie", async () => {
    const cases: Array<{ path: string; cookie?: string }> = [
        { path: "/auth/42/callback?code=mock-code&state=expected" },
        { path: "/auth/42/callback?code=mock-code", cookie: stateRequestCookie("expected") },
        { path: "/auth/42/callback?code=mock-code&state=different", cookie: stateRequestCookie("expected") },
    ];
    for (const scenario of cases) {
        const response = await get(scenario.path, scenario.cookie);
        assert.equal(response.status, 302);
        assert.equal(errorCode(response), "oauth_state_mismatch");
        const cleared = clearCookie(response, "oauth_state");
        assert.match(cleared, /Path=\/auth\/42/i);
        assert.match(cleared, /Expires=Thu, 01 Jan 1970/i);
    }
});

test("42 denial clears the state cookie and redirects with oauth_denied", async () => {
    const response = await get("/auth/42/callback?error=access_denied&error_description=user%20denied", stateRequestCookie("any-state"));
    assert.equal(response.status, 302);
    assert.equal(errorCode(response), "oauth_denied");
    assert.match(clearCookie(response, "oauth_state"), /Expires=Thu, 01 Jan 1970/i);
});

test("42 client token exchange failure maps to oauth_failed", async () => {
    mockFortytwoHttp(async (input) => {
        assert.equal(String(input), "https://api.intra.42.fr/oauth/token");
        return new Response("{}", { status: 401 });
    });
    const begun = await beginOAuth();
    const response = await get(`/auth/42/callback?code=mock-code&state=${begun.state}`, begun.cookie);
    assert.equal(response.status, 302);
    assert.equal(errorCode(response), "oauth_failed");
    clearCookie(response, "oauth_state");
});

test("42 client profile without email maps to oauth_email_missing", async () => {
    let calls = 0;
    mockFortytwoHttp(async (input) => {
        calls += 1;
        if (calls === 1) {
            assert.equal(String(input), "https://api.intra.42.fr/oauth/token");
            return new Response(JSON.stringify({ access_token: "mock-access-token" }), { status: 200 });
        }
        assert.equal(String(input), "https://api.intra.42.fr/v2/me");
        return new Response(JSON.stringify({ id: 42, login: "candidate" }), { status: 200 });
    });
    const begun = await beginOAuth();
    const response = await get(`/auth/42/callback?code=mock-code&state=${begun.state}`, begun.cookie);
    assert.equal(response.status, 302);
    assert.equal(errorCode(response), "oauth_email_missing");
    assert.equal(calls, 2);
    clearCookie(response, "oauth_state");
});

test("42 client sends the authorization code form and uses the token once to fetch its profile", async () => {
    let calls = 0;
    const profile: FortytwoProfile = {
        id: "424242", login: "ada42", email: "ada@example.com",
        firstName: "Ada", lastName: "Lovelace", imageLink: "https://cdn.example/ada.png",
    };
    const fetched = await originalFetchProfile("code-to-exchange", async (input, init) => {
        calls += 1;
        if (calls === 1) {
            assert.equal(String(input), "https://api.intra.42.fr/oauth/token");
            assert.equal(init?.method, "POST");
            const form = new URLSearchParams(String(init?.body));
            assert.equal(form.get("grant_type"), "authorization_code");
            assert.equal(form.get("client_id"), "test-42-client-id");
            assert.equal(form.get("client_secret"), "test-42-client-secret");
            assert.equal(form.get("code"), "code-to-exchange");
            assert.equal(form.get("redirect_uri"), env.FORTYTWO_REDIRECT_URI);
            return new Response(JSON.stringify({ access_token: "one-use-access-token" }), { status: 200 });
        }
        assert.equal(String(input), "https://api.intra.42.fr/v2/me");
        assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer one-use-access-token");
        return new Response(JSON.stringify({
            ...profile,
            first_name: "Ada",
            last_name: "Lovelace",
            image: { link: profile.imageLink },
            phone: "must-not-be-read",
            campus: "must-not-be-read",
        }), { status: 200 });
    });
    assert.deepEqual(fetched, profile);
    assert.equal(calls, 2);
});

test("RULE 3 creates a candidate, profile, OAuth account, and refresh cookie without exposing tokens", async () => {
    const providerUserId = String(Date.now());
    const expectedEmail = `candidate-${randomUUID()}@example.com`;
    const profile: FortytwoProfile = {
        id: providerUserId,
        login: "amina42",
        email: `  ${expectedEmail.toUpperCase()}  `,
        firstName: " Amina ",
        lastName: " Rahmani ",
        imageLink: "https://cdn.example/avatar.png",
    };
    const { response, begun } = await completeOAuth(profile, true);
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get("location")!);
    assert.equal(location.toString(), "https://hireflow.example/oauth/callback");
    assert.equal(location.search, "");
    const cookies = allSetCookies(response);
    const refreshCookie = cookies.find(value => /^refresh_token=/.test(value));
    assert(refreshCookie);
    assert.match(refreshCookie, /Max-Age=2592000/i);
    assert.match(refreshCookie, /Path=\/auth/i);
    assert(cookies.some(value => /^oauth_state=/.test(value) && /Expires=Thu, 01 Jan 1970/i.test(value)));
    assert.doesNotMatch(location.toString(), /mock-code|mock-access-token|refresh_token/i);

    const user = await prisma.user.findUniqueOrThrow({
        where: { email: expectedEmail },
        include: { candidateProfile: true, oauthAccounts: true },
    });
    ownedUserIds.add(user.id);
    assert.equal(user.role, "CANDIDATE");
    assert.equal(user.status, "ACTIVE");
    assert.equal(user.passwordHash, null);
    assert.equal(user.firstName, "Amina");
    assert.equal(user.lastName, "Rahmani");
    assert(user.candidateProfile);
    assert.equal(user.oauthAccounts.length, 1);
    assert.equal(user.oauthAccounts[0].provider, "FORTYTWO");
    assert.equal(user.oauthAccounts[0].providerUserId, providerUserId);
    const session = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hashToken(cookieValue(refreshCookie, "refresh_token")) },
    });
    assert.equal(session.rememberMe, true);
    assert(session.authenticatedAt);
    const refreshed = await post("/auth/refresh", {}, `refresh_token=${cookieValue(refreshCookie, "refresh_token")}`);
    assert.equal(refreshed.status, 200);
    const { verifyAccessToken } = await import("../src/modules/auth/tokens");
    const claims = await verifyAccessToken((await refreshed.json()).accessToken);
    assert.equal(claims.auth_time, Math.floor(session.authenticatedAt.getTime() / 1000));
    assert.equal(begun.state.length, 64);

    const passwordLogin = await post("/auth/login", { email: user.email, password: PASSWORD });
    assert.equal(passwordLogin.status, 401);
    assert.deepEqual(await passwordLogin.json(), { error: "Invalid credentials" });
});

test("42 names follow the display-name fallback rules", async () => {
    const cases = [
        { firstName: "  Ada ", lastName: " Lovelace ", login: "ada", email: "ada-one@example.test", expectedFirst: "Ada", expectedLast: "Lovelace" },
        { firstName: " Solo ", lastName: "  ", login: "solo-login", email: "solo@example.test", expectedFirst: "Solo", expectedLast: "" },
        { firstName: "", lastName: " ", login: "  forty-two  ", email: "login@example.test", expectedFirst: "forty-two", expectedLast: "" },
        { firstName: "", lastName: "", login: "  ", email: "local-part@example.test", expectedFirst: "local-part", expectedLast: "" },
    ];

    for (const [index, item] of cases.entries()) {
        const { response } = await completeOAuth({
            id: `42010${index}`,
            email: item.email,
            login: item.login,
            firstName: item.firstName,
            lastName: item.lastName,
            imageLink: null,
        });
        assert.equal(response.status, 302);
        const user = await prisma.user.findUniqueOrThrow({ where: { email: item.email } });
        ownedUserIds.add(user.id);
        assert.equal(user.firstName, item.expectedFirst);
        assert.equal(user.lastName, item.expectedLast);
    }
});

test("RULE 1 reuses the account for the same 42 ID without changing its email or name", async () => {
    const providerUserId = "420777";
    const first = await completeOAuth({
        id: providerUserId, login: "first-login", email: "first@example.test",
        firstName: "First", lastName: "Name", imageLink: null,
    });
    assert.equal(first.response.status, 302);
    const original = await prisma.user.findUniqueOrThrow({ where: { email: "first@example.test" } });
    ownedUserIds.add(original.id);
    const beforeCount = await prisma.user.count();

    const second = await completeOAuth({
        id: providerUserId, login: "changed-login", email: "changed@example.test",
        firstName: "Changed", lastName: "Name", imageLink: null,
    });
    assert.equal(second.response.status, 302);
    const afterCount = await prisma.user.count();
    assert.equal(afterCount, beforeCount);
    const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: original.id } });
    assert.equal(unchanged.email, "first@example.test");
    assert.equal(unchanged.firstName, "First");
    assert.equal(unchanged.lastName, "Name");
});

test("concurrent callbacks for the same 42 ID retry as a lookup", async () => {
    const profile: FortytwoProfile = {
        id: "420888", login: "race", email: "race@example.test",
        firstName: "Race", lastName: "Winner", imageLink: null,
    };
    mockProfile(profile);
    const first = await beginOAuth();
    const second = await beginOAuth();
    const responses = await Promise.all([
        get(`/auth/42/callback?code=mock-code&state=${first.state}`, first.cookie),
        get(`/auth/42/callback?code=mock-code&state=${second.state}`, second.cookie),
    ]);
    assert.deepEqual(responses.map(response => response.status), [302, 302]);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: profile.email } });
    ownedUserIds.add(user.id);
    assert.equal(await prisma.oAuthAccount.count({ where: { provider: "FORTYTWO", providerUserId: profile.id } }), 1);
    assert.equal(await prisma.user.count({ where: { email: profile.email } }), 1);
});

test("RULE 4 never links an existing email and creates no session", async () => {
    const existing = await createUser({ email: "existing-owner@example.test" });
    const { response } = await completeOAuth({
        id: "420999", login: "different-person", email: existing.email,
        firstName: "Different", lastName: "Person", imageLink: null,
    });
    assert.equal(errorCode(response), "oauth_email_already_registered");
    assert.equal(await prisma.oAuthAccount.count({ where: { provider: "FORTYTWO", providerUserId: "420999" } }), 0);
    assert.equal(await prisma.refreshToken.count({ where: { userId: existing.id } }), 0);
});

test("disabled 42 accounts receive no session", async () => {
    const user = await createUser({ email: "disabled@example.test", status: "SUSPENDED" });
    await prisma.oAuthAccount.create({
        data: { userId: user.id, provider: "FORTYTWO", providerUserId: "421111" },
    });
    const { response } = await completeOAuth({
        id: "421111", login: "disabled", email: "provider@example.test",
        firstName: "Disabled", lastName: "Account", imageLink: null,
    });
    assert.equal(errorCode(response), "account_disabled");
    assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 0);
});

test("missing OAuth configuration returns 503 on both routes while the service remains available", async () => {
    const configKeys = ["FORTYTWO_CLIENT_ID", "FORTYTWO_CLIENT_SECRET", "FORTYTWO_REDIRECT_URI", "FRONTEND_URL"] as const;
    for (const key of configKeys) {
        const value = env[key];
        env[key] = undefined;
        const start = await get("/auth/42");
        assert.equal(start.status, 503);
        assert.deepEqual(await start.json(), { error: "42 OAuth is not configured", code: "oauth_not_configured" });

        const callback = await get("/auth/42/callback?code=x&state=y", stateRequestCookie("y"));
        assert.equal(callback.status, 503);
        assert.deepEqual(await callback.json(), { error: "42 OAuth is not configured", code: "oauth_not_configured" });
        assert.match(clearCookie(callback, "oauth_state"), /Expires=Thu, 01 Jan 1970/i);

        const passwordLogin = await post("/auth/login", { email: `unconfigured-${key.toLowerCase()}@example.com`, password: PASSWORD });
        assert.equal(passwordLogin.status, 401);
        assert.deepEqual(await passwordLogin.json(), { error: "Invalid credentials" });
        env[key] = value;
    }

    const healthy = await get("/health");
    assert.equal(healthy.status, 200);
});

test("deleted Google and 42 identities can register fresh accounts while old cleanup is pending", async () => {
    const { exportJWK, generateKeyPair, SignJWT } = await import("jose");
    const { signAccessToken } = await import("../src/modules/auth/tokens");
    const google = await generateKeyPair("RS256");
    const key = { ...await exportJWK(google.publicKey), kid: "fixture", alg: "RS256" };
    const fetchReal = globalThis.fetch;
    const prior = { jobs: process.env.JOBS_SERVICE_URL, token: process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN };
    process.env.JOBS_SERVICE_URL = "http://company-cleanup.test";
    process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = "disposable-service-token";
    const requests: string[] = [];
    let outage = true;
    globalThis.fetch = async (input, init) => {
        const url = new URL(String(input));
        if (url.hostname === "www.googleapis.com") return Response.json({ keys: [key] });
        if (init?.method === "DELETE" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
            requests.push(url.pathname);
            return new Response(null, { status: outage && url.hostname === "notification" ? 503 : 204 });
        }
        return fetchReal(input, init);
    };
    try {
        for (const provider of ["GOOGLE", "FORTYTWO"] as const) {
            const email = `erasure-${randomUUID()}@example.com`;
            const providerId = provider === "GOOGLE" ? randomUUID() : String(Date.now());
            const login = async () => {
                if (provider === "GOOGLE") {
                    const idToken = await new SignJWT({ email, email_verified: true, given_name: "Test", family_name: "User" })
                        .setProtectedHeader({ alg: "RS256", kid: "fixture" })
                        .setSubject(providerId).setIssuer("https://accounts.google.com")
                        .setAudience(env.GOOGLE_CLIENT_ID!).setExpirationTime("5m").sign(google.privateKey);
                    return fetchReal(baseUrl + "/auth/google", {
                        method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ idToken, role: "CANDIDATE" }),
                    });
                }
                const { response } = await completeOAuth({
                    id: providerId, login: "erasure", email, firstName: "Test", lastName: "User", imageLink: null,
                });
                assert.equal(response.status, 302);
                return fetchReal(baseUrl + "/auth/refresh", {
                    method: "POST",
                    headers: { Cookie: allSetCookies(response).find(cookie => cookie.startsWith("refresh_token="))!.split(";")[0]! },
                });
            };
            const first = await login();
            assert.equal(first.status, 200);
            const old = await first.json();
            ownedUserIds.add(old.user.id);
            await prisma.candidateProfile.upsert({ where: { userId: old.user.id }, create: { userId: old.user.id, summary: "Erase" }, update: { summary: "Erase" } });
            await prisma.mfaChallenge.create({ data: { userId: old.user.id, tokenHash: randomUUID(), expiresAt: new Date() } });
            await prisma.mfaRecoveryCode.create({ data: { userId: old.user.id, codeHash: randomUUID() } });
            const erase = (token = old.accessToken) => fetchReal(baseUrl + "/auth/me", {
                method: "DELETE", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ confirm: "DELETE" }),
            });
            const staleToken = await signAccessToken(old.user, new Date(Date.now() - 6 * 60_000));
            assert.equal((await erase(staleToken)).status, 403);
            outage = true;
            assert.equal((await erase()).status, 503);
            assert.equal((await prisma.accountErasure.findUniqueOrThrow({ where: { userId: old.user.id } })).pending, true);
            for (const count of [
                prisma.user.count({ where: { id: old.user.id } }),
                prisma.candidateProfile.count({ where: { userId: old.user.id } }),
                prisma.oAuthAccount.count({ where: { userId: old.user.id } }),
                prisma.refreshToken.count({ where: { userId: old.user.id } }),
                prisma.mfaChallenge.count({ where: { userId: old.user.id } }),
                prisma.mfaRecoveryCode.count({ where: { userId: old.user.id } }),
            ]) assert.equal(await count, 0);
            const second = await login();
            assert.equal(second.status, 200);
            const fresh = await second.json();
            ownedUserIds.add(fresh.user.id);
            assert.notEqual(fresh.user.id, old.user.id);
            outage = false;
            requests.length = 0;
            const retried = await erase();
            assert.equal(retried.status, 204);
            assert.equal(retried.headers.has("set-cookie"), false);
            assert.equal(requests.length, 4);
            assert(requests.every(path => path.endsWith("/" + old.user.id)
                || path === `/internal/recruiters/${old.user.id}/account-membership`));
            assert.equal((await prisma.accountErasure.findUniqueOrThrow({ where: { userId: old.user.id } })).pending, false);
            assert.equal(await prisma.oAuthAccount.count({ where: { userId: fresh.user.id, provider, providerUserId: providerId } }), 1);
            assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: fresh.user.id } })).status, "ACTIVE");
        }
    } finally {
        globalThis.fetch = fetchReal;
        if (prior.jobs === undefined) delete process.env.JOBS_SERVICE_URL;
        else process.env.JOBS_SERVICE_URL = prior.jobs;
        if (prior.token === undefined) delete process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN;
        else process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = prior.token;
        await prisma.accountErasure.deleteMany({ where: { userId: { in: [...ownedUserIds] } } });
    }
});
