import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { after, afterEach, before, test } from "node:test";
import { promisify } from "node:util";

const companyDatabase = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
const identityDatabase = process.env.IDENTITY_TEST_DATABASE_URL;
assert(companyDatabase, "Set COMPANY_JOBS_TEST_DATABASE_URL to a disposable, migrated Company & Jobs database");
assert(identityDatabase, "Set IDENTITY_TEST_DATABASE_URL to a disposable, migrated Identity database");

const run = promisify(execFile);
const loadIdentity = createRequire(import.meta.url);
const keys = generateKeyPairSync("ed25519");
const serviceToken = randomBytes(32).toString("base64url");
const identityLookupToken = randomBytes(32).toString("base64url");
const listeners: Server[] = [];
const companyIds: number[] = [];
const identityIds: string[] = [];
type Account = { id: string; token: string };
let owner: Account;
let recruiter: Account;
let candidate: Account;
let nonmember: Account;
let suspended: Account;
let identityUrl: string;
let companyUrl: string;
let company: typeof import("../../src/lib/prisma.js").prisma;
let identity: typeof import("../../../identity/src/db/prisma.js").prisma;

async function listen(app: { listen: (port: number, host: string) => Server }) {
    const server = app.listen(0, "127.0.0.1");
    listeners.push(server);
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return `http://127.0.0.1:${address.port}`;
}

function request(base: string, path: string, token?: string, method = "GET", body?: object, headers = new Headers()) {
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (body) headers.set("Content-Type", "application/json");
    return fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
}

async function expectStatus(status: number, ...args: Parameters<typeof request>) {
    const response = await request(...args);
    await response.body?.cancel();
    assert.equal(response.status, status, `${args[3] ?? "GET"} ${args[1]}`);
}

async function register(role: "CANDIDATE" | "RECRUITER"): Promise<Account> {
    const email = `${randomUUID()}@example.test`;
    const password = randomBytes(24).toString("base64url");
    const registered = await request(identityUrl, "/auth/register", undefined, "POST", {
        firstName: "Test", lastName: "Member", email, password, role,
    });
    assert.equal(registered.status, 201);
    const { user } = await registered.json();
    identityIds.push(user.id);
    const loggedIn = await request(identityUrl, "/auth/login", undefined, "POST", { email, password });
    assert.equal(loggedIn.status, 200);
    const { accessToken } = await loggedIn.json();
    assert.equal(typeof accessToken, "string");
    return { id: user.id, token: accessToken };
}

async function newCompany() {
    const { id } = await company.company.create({ data: { name: "Membership test " + randomUUID() } });
    companyIds.push(id);
    return id;
}

function bootstrap(companyId: number, userId: string) {
    return run(process.execPath, ["--import", "tsx", "scripts/bootstrap-company-owner.ts", String(companyId), userId]);
}

async function ownedCompany() {
    const id = await newCompany();
    await bootstrap(id, owner.id);
    return id;
}

const membersPath = (companyId: number) => `/api/company-jobs/companies/${companyId}/members`;
const lookupPath = (companyId: number, userId: string) => `/internal/companies/${companyId}/recruiters/${userId}`;
const eligibilityPath = (userId: string) => `/internal/recruiters/${userId}`;
const companyLookupPath = (userId: string) => `/internal/recruiters/${userId}/company`;

async function add(id: number, account: Account, role: "OWNER" | "RECRUITER" = "RECRUITER") {
    await expectStatus(201, companyUrl, membersPath(id), owner.token, "POST", { identityUserId: account.id, role });
}

function changeClaims(accessToken: string, patch: object) {
    const [header, payload] = accessToken.split(".");
    const claims = { ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")), ...patch };
    const message = `${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
    const signature = sign(null, Buffer.from(message), keys.privateKey).toString("base64url");
    return `${message}.${signature}`;
}

before(async () => {
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = identityDatabase;
    process.env.JWT_PRIVATE_KEY_B64 = keys.privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
    process.env.JWT_PUBLIC_KEY_B64 = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = identityLookupToken;
    process.env.ACCESS_TOKEN_TTL = "15m";
    identity = loadIdentity("../../../identity/src/db/prisma.ts").prisma;
    await identity.$connect();
    identityUrl = await listen(loadIdentity("../../../identity/src/app.ts").app);
    [owner, recruiter, candidate, nonmember, suspended] = await Promise.all([
        register("RECRUITER"), register("RECRUITER"), register("CANDIDATE"), register("RECRUITER"), register("RECRUITER"),
    ]);
    await identity.user.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });

    process.env.DATABASE_URL = companyDatabase;
    process.env.IDENTITY_SERVICE_URL = identityUrl;
    process.env.COMPANY_JOBS_INTERNAL_TOKEN = serviceToken;
    ({ prisma: company } = await import("../../src/lib/prisma.js"));
    await company.$connect();
    companyUrl = await listen((await import("../../src/app.js")).default);
});

afterEach(async () => {
    if (companyIds.length) {
        await company.company.deleteMany({ where: { id: { in: companyIds } } });
        companyIds.length = 0;
    }
});

after(async () => {
    for (const server of listeners.reverse()) {
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    try {
        if (identityIds.length) await identity.user.deleteMany({ where: { id: { in: identityIds } } });
    } finally {
        await company?.$disconnect();
        await identity?.$disconnect();
    }
});

test("Identity recruiter eligibility requires its own service credential", async () => {
    await expectStatus(401, identityUrl, eligibilityPath(recruiter.id), recruiter.token);
    await expectStatus(401, identityUrl, eligibilityPath(recruiter.id), serviceToken);
    await expectStatus(204, identityUrl, eligibilityPath(recruiter.id), identityLookupToken);
    for (const id of [candidate.id, suspended.id, randomUUID()]) {
        await expectStatus(404, identityUrl, eligibilityPath(id), identityLookupToken);
    }
});

test("company member routes reject missing, expired, forged and wrong-issuer JWTs", async () => {
    const id = await newCompany();
    const [header, payload, signature] = owner.token.split(".");
    const changedSignature = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
    for (const token of [
        undefined,
        serviceToken,
        changeClaims(owner.token, { exp: Math.floor(Date.now() / 1000) - 1 }),
        `${header}.${payload}.${changedSignature}`,
        changeClaims(owner.token, { iss: "another-issuer" }),
        changeClaims(owner.token, { sub: "not-a-uuid" }),
    ]) {
        await expectStatus(401, companyUrl, membersPath(id), token);
    }
    await expectStatus(403, companyUrl, membersPath(id), candidate.token);
});

test("only trusted bootstrap can assign the first owner of an existing company", async () => {
    const id = await newCompany();
    await expectStatus(404, companyUrl, membersPath(id), owner.token, "POST", { identityUserId: owner.id, role: "OWNER" });
    await assert.rejects(bootstrap(id, candidate.id), { code: 1 });
    await bootstrap(id, owner.id);
    await assert.rejects(bootstrap(id, recruiter.id), { code: 1 });
    const response = await request(companyUrl, membersPath(id), owner.token);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { members: [{ companyId: id, identityUserId: owner.id, role: "OWNER" }] });
});

test("internal resolution requires the service token and verifies the company and member together", async () => {
    const id = await ownedCompany();
    const otherCompany = await newCompany();
    await add(id, recruiter);
    const path = lookupPath(id, recruiter.id);
    for (const token of [undefined, owner.token, identityLookupToken]) {
        await expectStatus(401, companyUrl, path, token);
    }
    const member = await request(companyUrl, path, serviceToken);
    assert.equal(member.status, 200);
    assert.deepEqual(await member.json(), { companyId: id, identityUserId: recruiter.id, role: "RECRUITER", canRecruit: true });
    const ownerMembership = await request(companyUrl, lookupPath(id, owner.id), serviceToken);
    assert.equal(ownerMembership.status, 200);
    assert.deepEqual(await ownerMembership.json(), { companyId: id, identityUserId: owner.id, role: "OWNER", canRecruit: true });
    await expectStatus(404, companyUrl, lookupPath(otherCompany, recruiter.id), serviceToken);
    await expectStatus(404, companyUrl, lookupPath(id, nonmember.id), serviceToken);
    await expectStatus(400, companyUrl, lookupPath(id, "invalid"), serviceToken);
});

test("internal recruiter company lookup returns a single company for either role", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    for (const account of [owner, recruiter]) {
        const response = await request(companyUrl, companyLookupPath(account.id), serviceToken);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { companyId: id });
    }
    await expectStatus(401, companyUrl, companyLookupPath(owner.id), owner.token);
    await expectStatus(404, companyUrl, companyLookupPath(nonmember.id), serviceToken);
    await expectStatus(400, companyUrl, companyLookupPath("invalid"), serviceToken);
});

test("a recruiter membership grants recruiting permission without member management", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const path = membersPath(id);
    await expectStatus(403, companyUrl, path, recruiter.token);
    await expectStatus(403, companyUrl, path, recruiter.token, "POST", { identityUserId: nonmember.id, role: "RECRUITER" });
    await expectStatus(403, companyUrl, `${path}/${recruiter.id}`, recruiter.token, "PATCH", { role: "OWNER" });
    await expectStatus(403, companyUrl, `${path}/${owner.id}`, recruiter.token, "DELETE");
    await expectStatus(404, companyUrl, path, nonmember.token, "GET", undefined, new Headers({ "x-user-id": owner.id }));
});

test("owner authority is scoped to the requested company", async () => {
    const id = await newCompany();
    await bootstrap(id, recruiter.id);
    const path = membersPath(id);
    await expectStatus(404, companyUrl, path, owner.token);
    await expectStatus(404, companyUrl, path, owner.token, "POST", { identityUserId: nonmember.id, role: "RECRUITER" });
    await expectStatus(404, companyUrl, `${path}/${recruiter.id}`, owner.token, "PATCH", { role: "RECRUITER" });
    await expectStatus(404, companyUrl, `${path}/${recruiter.id}`, owner.token, "DELETE");
    await expectStatus(404, companyUrl, lookupPath(id, nonmember.id), serviceToken);
});

test("owners can grant membership only to existing active Identity recruiters", async () => {
    const id = await ownedCompany();
    const path = membersPath(id);
    for (const identityUserId of [randomUUID(), candidate.id, suspended.id]) {
        await expectStatus(404, companyUrl, path, owner.token, "POST", { identityUserId, role: "RECRUITER" });
        await expectStatus(404, companyUrl, lookupPath(id, identityUserId), serviceToken);
    }
    await expectStatus(400, companyUrl, path, owner.token, "POST", { identityUserId: "invalid", role: "OWNER" });
    await expectStatus(400, companyUrl, path, owner.token, "POST", { identityUserId: recruiter.id, role: "ADMIN" });
});

test("adding an existing member again returns a same-company conflict", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const response = await request(companyUrl, membersPath(id), owner.token, "POST", { identityUserId: recruiter.id, role: "OWNER" });
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: "Recruiter already belongs to this company" });
});

test("an OWNER and a RECRUITER cannot join a second company, even in a different role", async () => {
    const first = await ownedCompany();
    const second = await newCompany();
    await bootstrap(second, nonmember.id);
    await add(first, recruiter);

    for (const [account, role] of [[owner, "RECRUITER"], [recruiter, "OWNER"]] as const) {
        const response = await request(companyUrl, membersPath(second), nonmember.token, "POST", { identityUserId: account.id, role });
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), { error: "Recruiter already belongs to another company" });
    }

    const empty = await newCompany();
    await assert.rejects(bootstrap(empty, owner.id), { code: 1, stderr: /Recruiter already belongs to another company/ });
    await assert.rejects(bootstrap(empty, recruiter.id), { code: 1, stderr: /Recruiter already belongs to another company/ });
    assert.equal(await company.companyMember.count({ where: { companyId: empty } }), 0);

    await expectStatus(204, companyUrl, `${membersPath(first)}/${recruiter.id}`, owner.token, "DELETE");
    await expectStatus(404, companyUrl, companyLookupPath(recruiter.id), serviceToken);
    await expectStatus(201, companyUrl, membersPath(second), nonmember.token, "POST", { identityUserId: recruiter.id, role: "RECRUITER" });
});

test("concurrent requests to different companies create exactly one membership", async () => {
    const first = await ownedCompany();
    const second = await newCompany();
    await bootstrap(second, nonmember.id);

    const responses = await Promise.all([
        request(companyUrl, membersPath(first), owner.token, "POST", { identityUserId: recruiter.id, role: "RECRUITER" }),
        request(companyUrl, membersPath(second), nonmember.token, "POST", { identityUserId: recruiter.id, role: "OWNER" }),
    ]);
    assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
    const created = await responses.find(response => response.status === 201)!.json();
    assert.deepEqual(await responses.find(response => response.status === 409)!.json(), { error: "Recruiter already belongs to another company" });
    assert.deepEqual(await company.companyMember.findMany({ where: { identityUserId: recruiter.id } }), [created]);
    await assert.rejects(company.companyMember.create({ data: {
        companyId: created.companyId === first ? second : first, identityUserId: recruiter.id, role: "RECRUITER",
    } }), { code: "P2002" });
});

test("an owner can change company roles and revoke recruiting permission", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const path = `${membersPath(id)}/${recruiter.id}`;
    const promoted = await request(companyUrl, path, owner.token, "PATCH", { role: "OWNER" });
    assert.equal(promoted.status, 200);
    assert.deepEqual(await promoted.json(), { companyId: id, identityUserId: recruiter.id, role: "OWNER" });
    await expectStatus(200, companyUrl, membersPath(id), recruiter.token);
    await expectStatus(200, companyUrl, path, owner.token, "PATCH", { role: "RECRUITER" });
    await expectStatus(403, companyUrl, membersPath(id), recruiter.token);
    await expectStatus(204, companyUrl, path, owner.token, "DELETE");
    await expectStatus(404, companyUrl, lookupPath(id, recruiter.id), serviceToken);
    await expectStatus(404, companyUrl, membersPath(id), recruiter.token);
});

test("concurrent role changes leave at least one company owner", async () => {
    const id = await ownedCompany();
    await add(id, recruiter, "OWNER");
    const path = membersPath(id);
    const changes = await Promise.all([owner, recruiter].map(async account => {
        const response = await request(companyUrl, `${path}/${account.id}`, account.token, "PATCH", { role: "RECRUITER" });
        await response.body?.cancel();
        return response.status;
    }));
    assert.deepEqual(changes.sort(), [200, 409]);
    const remaining = (await company.company.findUniqueOrThrow({ where: { id }, include: { members: true } }))
        .members.filter(member => member.role === "OWNER");
    assert.equal(remaining.length, 1);
    const lastOwner = remaining[0].identityUserId === owner.id ? owner : recruiter;
    await expectStatus(409, companyUrl, `${path}/${lastOwner.id}`, lastOwner.token, "DELETE");
});
