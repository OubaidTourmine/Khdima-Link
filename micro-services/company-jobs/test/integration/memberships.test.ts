import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { after, afterEach, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import type { Prisma } from "../../src/generated/prisma/client.js";

const companyDatabase = process.env.COMPANY_JOBS_TEST_DATABASE_URL;
const identityDatabase = process.env.IDENTITY_TEST_DATABASE_URL;
assert(companyDatabase, "Set COMPANY_JOBS_TEST_DATABASE_URL to a disposable, migrated Company & Jobs database");
assert(identityDatabase, "Set IDENTITY_TEST_DATABASE_URL to a disposable, migrated Identity database");

const run = promisify(execFile);
const loadIdentity = createRequire(import.meta.url);
const keys = generateKeyPairSync("ed25519");
const serviceToken = randomBytes(32).toString("base64url");
const identityLookupToken = randomBytes(32).toString("base64url");
const identityDisplayNamesToken = randomBytes(32).toString("base64url");
const listeners: Server[] = [];
const companyIds: number[] = [];
const identityIds: string[] = [];
type Account = { id: string; token: string; email: string };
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

async function register(role: "CANDIDATE" | "RECRUITER", name = { firstName: "Test", lastName: "Member" }): Promise<Account> {
    const email = `${randomUUID()}@example.test`;
    const password = randomBytes(24).toString("base64url");
    const registered = await request(identityUrl, "/auth/register", undefined, "POST", {
        ...name, email, password, role,
    });
    assert.equal(registered.status, 201);
    const { user } = await registered.json();
    identityIds.push(user.id);
    const loggedIn = await request(identityUrl, "/auth/login", undefined, "POST", { email, password });
    assert.equal(loggedIn.status, 200);
    const { accessToken } = await loggedIn.json();
    assert.equal(typeof accessToken, "string");
    return { id: user.id, token: accessToken, email };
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
const companiesPath = "/api/company-jobs/companies";
const myCompanyPath = companiesPath + "/me";
const companyInvitationsPath = myCompanyPath + "/invitations";
const invitationsPath = "/api/company-jobs/invitations";
const invitationAction = (id: string, action: "accept" | "decline" | "cancel") => `${invitationsPath}/${id}/${action}`;
const companyProfile = {
    name: "SQLI",
    description: "Digital technology and consulting company.",
    industry: "Information Technology",
    companySize: "1001-5000",
    country: "Morocco",
    city: "Rabat",
};
const lookupPath = (companyId: number, userId: string) => `/internal/companies/${companyId}/recruiters/${userId}`;
const eligibilityPath = (userId: string) => `/internal/recruiters/${userId}`;
const companyLookupPath = (userId: string) => `/internal/recruiters/${userId}/company`;

async function invite(email: string, actor: Account = owner) {
    const response = await request(companyUrl, companyInvitationsPath, actor.token, "POST", { email });
    const body = await response.json();
    assert.equal(response.status, 201, JSON.stringify(body));
    return body.invitation;
}

async function add(id: number, account: Account, role: "OWNER" | "RECRUITER" = "RECRUITER", actor: Account = owner) {
    const invitation = await invite(account.email, actor);
    assert.equal(invitation.companyId, id);
    await expectStatus(200, companyUrl, invitationAction(invitation.id, "accept"), account.token, "PATCH");
    if (role === "OWNER") {
        await expectStatus(200, companyUrl, `${membersPath(id)}/${account.id}`, actor.token, "PATCH", { role });
    }
}

async function myMembershipTag(account: Account) {
    const response = await request(companyUrl, myCompanyPath, account.token);
    assert.equal(response.status, 200);
    await response.body?.cancel();
    const tag = response.headers.get("Membership-ETag");
    assert(tag);
    return tag;
}

function leave(account: Account, tag: string) {
    return request(companyUrl, myCompanyPath + "/membership", account.token, "DELETE", undefined, new Headers({ "If-Match": tag }));
}

function changeClaims(accessToken: string, patch: object) {
    const [header, payload] = accessToken.split(".");
    const claims = { ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")), ...patch };
    const message = `${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
    const signature = sign(null, Buffer.from(message), keys.privateKey).toString("base64url");
    return `${message}.${signature}`;
}

async function createCompany(token?: string, body: object = companyProfile) {
    const response = await request(companyUrl, companiesPath, token, "POST", body);
    const data = await response.json();
    if (response.status === 201) companyIds.push(data.company.id);
    return { status: response.status, data };
}

before(async () => {
    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = identityDatabase;
    process.env.JWT_PRIVATE_KEY_B64 = keys.privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
    process.env.JWT_PUBLIC_KEY_B64 = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = identityLookupToken;
    process.env.IDENTITY_DISPLAY_NAMES_TOKEN = identityDisplayNamesToken;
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
        const departures = await company.membershipDeparture.findMany({
            where: { companyId: { in: companyIds } }, select: { membershipId: true },
        });
        await company.$transaction([
            company.membershipOutbox.deleteMany({ where: { membershipId: { in: departures.map(row => row.membershipId) } } }),
            ...companyIds.map(companyId => company.membershipOutbox.deleteMany({
                where: { membershipId: null, payload: { path: ["companyId"], equals: String(companyId) } },
            })),
            company.membershipDeparture.deleteMany({ where: { companyId: { in: companyIds } } }),
            company.job.deleteMany({ where: { companyId: { in: companyIds } } }),
            company.company.deleteMany({ where: { id: { in: companyIds } } }),
        ]);
        companyIds.length = 0;
    }
});

test("creates a company with the verified recruiter as owner and grants existing owner permissions", async () => {
    const optional = {
        website: "https://www.sqli.com",
        contactEmail: "jobs+sqli@example.com",
        foundedYear: 1990,
        linkedinUrl: "https://www.linkedin.com/company/sqli",
    };
    const { status, data } = await createCompany(owner.token, {
        ...companyProfile, ...optional, name: " SQLI ", website: " https://www.sqli.com ", companySize: " 1001-5000 ",
        contactEmail: ` ${optional.contactEmail} `,
    });
    assert.equal(status, 201);
    const id = data.company.id;
    assert.ok(Number.isInteger(id));
    const membership = { companyId: id, identityUserId: owner.id, role: "OWNER" };
    const stored = { id, ...companyProfile, ...optional };
    assert.deepEqual(data, { company: { ...stored, logoUrl: null }, membership });
    assert.deepEqual(await company.company.findUnique({ where: { id } }), { ...stored, deletedAt: null });
    assert.deepEqual(await company.companyMember.findUnique({
        where: { identityUserId: owner.id }, select: { companyId: true, identityUserId: true, role: true },
    }), membership);

    const members = await request(companyUrl, membersPath(id), owner.token);
    assert.equal(members.status, 200);
    assert.deepEqual(await members.json(), { members: [{
        ...membership, membershipTag: await myMembershipTag(owner), firstName: "Test", lastName: "Member",
        email: owner.email, isCurrentUser: true, isProtected: true,
    }] });
    await expectStatus(409, companyUrl, `${membersPath(id)}/${owner.id}`, owner.token, "PATCH", { role: "RECRUITER" });
    await expectStatus(409, companyUrl, `${membersPath(id)}/${owner.id}`, owner.token, "DELETE");
    await add(id, recruiter);
    await expectStatus(204, companyUrl, `${membersPath(id)}/${recruiter.id}`, owner.token, "DELETE");
});

test("rejects missing or invalid authentication and candidate accounts", async () => {
    for (const token of [undefined, "invalid-token", changeClaims(owner.token, { exp: 1 })]) {
        assert.deepEqual(await createCompany(token), { status: 401, data: { error: "Unauthorized" } });
    }
    assert.deepEqual(await createCompany(candidate.token), {
        status: 403, data: { error: "Recruiter access is required" },
    });
});

test("rejects malformed, incomplete, invalid and server-controlled company input", async () => {
    const malformed = await fetch(companyUrl + companiesPath, {
        method: "POST",
        headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
        body: "{broken",
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: "invalid_json" });
    await expectStatus(400, companyUrl, companiesPath, owner.token, "POST");

    const invalidProfiles = [
        {},
        [],
        ...Object.keys(companyProfile).map(field => ({ ...companyProfile, [field]: undefined })),
        ...Object.keys(companyProfile).map(field => ({ ...companyProfile, [field]: "   " })),
        { ...companyProfile, name: 42 },
        { ...companyProfile, name: "a".repeat(151) },
        { ...companyProfile, description: "a".repeat(5001) },
        { ...companyProfile, industry: "a".repeat(101) },
        { ...companyProfile, companySize: "11-49" },
        { ...companyProfile, website: "ftp://sqli.com" },
        { ...companyProfile, website: "/company" },
        { ...companyProfile, website: "https:///sqli.com" },
        { ...companyProfile, website: "https://user:pass@sqli.com" },
        { ...companyProfile, website: "https://sqli.com/" + "a".repeat(2048) },
        { ...companyProfile, contactEmail: "jobs@example" },
        { ...companyProfile, contactEmail: "Jobs <jobs@example.com>" },
        { ...companyProfile, contactEmail: "jobs\u0000@example.com" },
        { ...companyProfile, linkedinUrl: "http://www.linkedin.com/company/sqli" },
        { ...companyProfile, linkedinUrl: "https://www.linkedin.com.example.test/company/sqli" },
        { ...companyProfile, linkedinUrl: "https://www.linkedin.com/in/sqli" },
        { ...companyProfile, linkedinUrl: "https://www.linkedin.com/company/" },
        ...[1799, new Date().getUTCFullYear() + 1, "1990", 1990.5].map(foundedYear => ({ ...companyProfile, foundedYear })),
        ...["id", "ownerId", "identityUserId", "role", "members", "jobs", "__proto__"]
            .map(field => ({ ...companyProfile, [field]: owner.id })),
    ];
    for (const profile of invalidProfiles) {
        const { status, data } = await createCompany(owner.token, profile);
        assert.equal(status, 400, JSON.stringify(profile));
        assert.equal(typeof data.error, "string");
    }
    assert.equal(await company.companyMember.findUnique({ where: { identityUserId: owner.id } }), null);
});

test("both existing membership roles block creation and preserve existing company, job and memberships", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const where = { id };
    const existing = await company.company.findUniqueOrThrow({ where, include: { members: { orderBy: { identityUserId: "asc" } } } });
    const job = await company.job.create({ data: {
        companyId: id, title: "Engineer", description: "Test position", location: "Rabat", workMode: "ONSITE",
    } });
    for (const { token } of [owner, recruiter]) {
        assert.deepEqual(await createCompany(token), {
            status: 409, data: { error: "Recruiter already belongs to another company" },
        });
    }
    assert.equal(await company.company.count({ where: { name: companyProfile.name } }), 0);
    assert.deepEqual(await company.company.findUniqueOrThrow({ where, include: { members: { orderBy: { identityUserId: "asc" } } } }), existing);
    assert.deepEqual(await company.job.findUniqueOrThrow({ where: { id: job.id } }), job);
});

test("accepts duplicate company names with distinct IDs and stores omitted optional fields as null", async () => {
    const first = await createCompany(owner.token);
    const second = await createCompany(recruiter.token);
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.notEqual(first.data.company.id, second.data.company.id);
    for (const { data } of [first, second]) {
        assert.deepEqual(data.company, {
            id: data.company.id, ...companyProfile, website: null, contactEmail: null,
            foundedYear: null, linkedinUrl: null, logoUrl: null,
        });
    }
});

test("concurrent creates for the same recruiter commit exactly one company", async () => {
    const names = ["Concurrent company A", "Concurrent company B"];
    const requests: ReturnType<typeof createCompany>[] = [];
    try {
        await company.$transaction(async db => {
            // Hold the first insert until the second request is waiting on the recipient lock.
            await db.$executeRaw`LOCK TABLE "Company" IN SHARE MODE`;
            for (const name of names) requests.push(createCompany(owner.token, { ...companyProfile, name }));
            const deadline = Date.now() + 3000;
            while (Date.now() < deadline) {
                const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
                    SELECT count(*)::int AS waiting FROM pg_locks
                    WHERE NOT granted AND (locktype = 'advisory' OR
                        (relation = '"Company"'::regclass AND mode = 'RowExclusiveLock'))
                `;
                if (waiting === 2) return;
                await delay(25);
            }
            assert.fail("Expected one blocked company insert and one waiting recipient lock");
        });
    } finally {
        await Promise.all(requests);
    }
    const responses = await Promise.all(requests);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
    assert.deepEqual(responses.find(({ status }) => status === 409)?.data, {
        error: "Recruiter already belongs to another company",
    });
    const success = responses.find(({ status }) => status === 201);
    assert(success);
    const [{ deletedAt, ...stored }] = await company.company.findMany({ where: { name: { in: names } } });
    assert.equal(deletedAt, null);
    assert.deepEqual({ ...stored, logoUrl: null }, success.data.company);
    assert.deepEqual(await company.companyMember.findUnique({
        where: { identityUserId: owner.id }, select: { companyId: true, identityUserId: true, role: true },
    }), success?.data.membership);
});

test("rolls back the new company when its owner membership insert fails", async () => {
    const name = "Company rollback fixture";
    await company.$executeRaw`CREATE FUNCTION reject_test_owner_membership() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF EXISTS (SELECT 1 FROM "Company" WHERE id = NEW."companyId" AND name = 'Company rollback fixture') THEN
                RAISE EXCEPTION 'Test owner membership failure';
            END IF;
            RETURN NEW;
        END;
    $$`;
    try {
        await company.$executeRaw`
            CREATE TRIGGER reject_test_owner_membership BEFORE INSERT ON "CompanyMember"
            FOR EACH ROW EXECUTE FUNCTION reject_test_owner_membership()
        `;
        assert.deepEqual(await createCompany(owner.token, { ...companyProfile, name }), {
            status: 500, data: { error: "Internal server error" },
        });
        assert.equal(await company.company.count({ where: { name } }), 0);
        assert.equal(await company.companyMember.findUnique({ where: { identityUserId: owner.id } }), null);
    } finally {
        await company.$executeRaw`DROP TRIGGER IF EXISTS reject_test_owner_membership ON "CompanyMember"`;
        await company.$executeRaw`DROP FUNCTION reject_test_owner_membership()`;
    }
    assert.equal((await createCompany(owner.token, { ...companyProfile, name })).status, 201);
});

test("an unrelated Prisma uniqueness violation returns an internal error", async () => {
    const name = "Company unrelated unique fixture";
    const existing = await company.company.create({ data: { name } });
    companyIds.push(existing.id);
    await company.$executeRaw`
        CREATE UNIQUE INDEX company_test_unique_name ON "Company" ("name")
        WHERE "name" = 'Company unrelated unique fixture'
    `;
    try {
        assert.deepEqual(await createCompany(owner.token, { ...companyProfile, name }), {
            status: 500, data: { error: "Internal server error" },
        });
        assert.equal(await company.company.count({ where: { name } }), 1);
        assert.equal(await company.companyMember.findUnique({ where: { identityUserId: owner.id } }), null);
    } finally {
        await company.$executeRaw`DROP INDEX company_test_unique_name`;
    }
});

test("public company lookup exposes only the profile and validates the company ID", async () => {
    const created = await createCompany(owner.token, { ...companyProfile, contactEmail: "jobs@example.com" });
    assert.equal(created.status, 201);
    const { contactEmail, ...profile } = created.data.company;
    assert.equal(contactEmail, "jobs@example.com");
    const response = await request(companyUrl, `${companiesPath}/${profile.id}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { company: profile });

    for (const id of ["0", "-1", "2147483648", "1.5", "not-an-id", "%ZZ"]) {
        const invalid = await request(companyUrl, `${companiesPath}/${id}`);
        assert.equal(invalid.status, 400, id);
        assert.deepEqual(await invalid.json(), { error: "Invalid company ID" });
    }
    const missing = await request(companyUrl, `${companiesPath}/2147483647`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: "Company not found" });
    await expectStatus(404, companyUrl, companiesPath);
});

test("authenticated profile lookup returns only the verified recruiter's role and company", async () => {
    const created = await createCompany(owner.token);
    assert.equal(created.status, 201);
    const profile = created.data.company;
    await add(profile.id, recruiter);

    for (const { token, role } of [
        { token: owner.token, role: "OWNER" },
        { token: recruiter.token, role: "RECRUITER" },
    ]) {
        const response = await request(companyUrl, myCompanyPath, token);
        assert.equal(response.status, 200);
        assert.ok(response.headers.get("Membership-ETag"));
        assert.deepEqual(await response.json(), { company: profile, membership: { role } });
    }
    const missing = await request(companyUrl, `${myCompanyPath}?companyId=${profile.id}&identityUserId=${owner.id}`, nonmember.token);
    assert.equal(missing.status, 200);
    assert.equal(missing.headers.get("Membership-ETag"), null);
    assert.deepEqual(await missing.json(), { company: null, membership: null });
    await expectStatus(401, companyUrl, myCompanyPath);
    await expectStatus(403, companyUrl, myCompanyPath, candidate.token);
});

test("an owner can edit profile fields partially, use a duplicate display name, and clear optional fields", async () => {
    const created = await createCompany(owner.token);
    assert.equal(created.status, 201);
    const original = created.data.company;
    const other = await createCompany(nonmember.token, { ...companyProfile, name: "Shared company name" });
    assert.equal(other.status, 201);
    const changes = {
        name: other.data.company.name,
        city: "Casablanca",
        website: "https://example.com",
        contactEmail: "new-jobs@example.com",
        foundedYear: 2000,
        linkedinUrl: "https://www.linkedin.com/company/example",
    };
    const edited = await request(companyUrl, myCompanyPath, owner.token, "PATCH", {
        ...changes, name: ` ${changes.name} `, city: " Casablanca ",
    });
    assert.equal(edited.status, 200);
    assert.deepEqual(await edited.json(), {
        company: { ...original, ...changes }, membership: { role: "OWNER" },
    });

    const clear = { website: null, contactEmail: null, foundedYear: null, linkedinUrl: null };
    const cleared = await request(companyUrl, myCompanyPath, owner.token, "PATCH", clear);
    assert.equal(cleared.status, 200);
    const expected = { ...original, ...changes, ...clear };
    assert.deepEqual(await cleared.json(), { company: expected, membership: { role: "OWNER" } });
    const publicProfile = await request(companyUrl, `${companiesPath}/${original.id}`);
    assert.equal(publicProfile.status, 200);
    const { contactEmail, ...publicCompany } = expected;
    assert.equal(contactEmail, null);
    assert.deepEqual(await publicProfile.json(), { company: publicCompany });
    const { deletedAt, ...otherCompany } = await company.company.findUniqueOrThrow({ where: { id: other.data.company.id } });
    assert.equal(deletedAt, null);
    assert.deepEqual({ ...otherCompany, logoUrl: null }, other.data.company);
});

test("editing is reserved for a verified owner of the resolved company", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const before = await company.company.findUniqueOrThrow({ where: { id } });
    const patch = { name: "Unauthorized edit" };
    for (const { status, token, error } of [
        { status: 403, token: recruiter.token, error: "Company owner access is required" },
        { status: 403, token: candidate.token, error: "Recruiter access is required" },
        { status: 401, token: undefined, error: "Unauthorized" },
        { status: 401, token: "invalid-token", error: "Unauthorized" },
        { status: 404, token: nonmember.token, error: "Company membership not found" },
    ]) {
        const response = await request(companyUrl, myCompanyPath, token, "PATCH", patch);
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { error });
    }
    assert.deepEqual(await company.company.findUnique({ where: { id } }), before);
});

test("editing rejects empty bodies, invalid fields and server-controlled fields without writing", async () => {
    const id = await ownedCompany();
    const before = await company.company.findUniqueOrThrow({ where: { id } });
    await expectStatus(400, companyUrl, myCompanyPath, owner.token, "PATCH");
    const invalid = [
        {}, [],
        ...Object.keys(companyProfile).flatMap(field => [{ [field]: null }, { [field]: " " }]),
        { name: "a".repeat(151) },
        { name: "changed", description: "a".repeat(5001) },
        { companySize: "11-49" },
        { website: "relative/path" },
        { website: "" },
        { contactEmail: "" },
        { contactEmail: "jobs@-example.com" },
        { logoUrl: "https://example.com/logo.png" },
        { linkedinUrl: "https://www.linkedin.com/in/example" },
        { foundedYear: 1799 },
        { foundedYear: new Date().getUTCFullYear() + 1 },
        { foundedYear: "2000" },
        ...["id", "companyId", "ownerId", "identityUserId", "role", "membership", "members", "jobs", "__proto__"]
            .map(field => ({ name: "changed", [field]: "protected" })),
    ];
    for (const patch of invalid) {
        const response = await request(companyUrl, myCompanyPath, owner.token, "PATCH", patch);
        assert.equal(response.status, 400, JSON.stringify(patch));
        assert.equal(typeof (await response.json()).error, "string");
    }
    const malformed = await fetch(companyUrl + myCompanyPath, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
        body: "{broken",
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: "invalid_json" });
    assert.deepEqual(await company.company.findUnique({ where: { id } }), before);
});

test("an owner can complete a legacy profile in multiple updates", async () => {
    const id = await ownedCompany();
    const { deletedAt, ...original } = await company.company.findUniqueOrThrow({ where: { id } });
    assert.equal(deletedAt, null);
    assert.equal(original.industry, null);
    assert.equal(original.description, null);

    const first = await request(companyUrl, myCompanyPath, owner.token, "PATCH", { industry: companyProfile.industry });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), {
        company: { ...original, industry: companyProfile.industry, logoUrl: null }, membership: { role: "OWNER" },
    });
    const second = await request(companyUrl, myCompanyPath, owner.token, "PATCH", {
        name: companyProfile.name,
        description: companyProfile.description,
        country: companyProfile.country,
        city: companyProfile.city,
        companySize: companyProfile.companySize,
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), {
        company: { ...original, ...companyProfile, logoUrl: null }, membership: { role: "OWNER" },
    });
});

test("an owner can upload and replace the public company logo with PNG, JPEG, and WebP", async () => {
    const id = await ownedCompany();
    const path = `${companiesPath}/${id}/logo`;
    await expectStatus(404, companyUrl, path);
    await expectStatus(400, companyUrl, `${companiesPath}/0/logo`);

    // Real one-pixel images. The WebP fixture also tests an exactly 2 MiB RIFF container.
    const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWNgYGAAAAAEAAGjChXjAAAAAElFTkSuQmCC",
        "base64",
    );
    const jpeg = Buffer.from(`
        /9j/4AAQSkZJRgABAQEAYABgAAD//gA7Q1JFQVRPUjogZ2QtanBlZyB2MS4wICh1c2luZyBJSkcgSlBFRyB2NjIpLCBxdWFs
        aXR5ID0gODAK/9sAQwAGBAUGBQQGBgUGBwcGCAoQCgoJCQoUDg8MEBcUGBgXFBYWGh0lHxobIxwWFiAsICMmJykqKRkfLTAt
        KDAlKCko/9sAQwEHBwcKCAoTCgoTKBoWGigoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgo
        KCgo/8AAEQgAAQABAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQE
        AAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RV
        VldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY
        2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQE
        AAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNU
        VVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW
        19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8A+VKKKKAP/9k=
    `, "base64");
    const webpPixel = Buffer.from("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v02aAA=", "base64");
    const webp = Buffer.alloc(2 * 1024 * 1024);
    webpPixel.copy(webp);
    webp.writeUInt32LE(webp.length - 8, 4);
    webp.write("JUNK", webpPixel.length);
    webp.writeUInt32LE(webp.length - webpPixel.length - 8, webpPixel.length + 4);

    function upload(body: Buffer, mediaType: string, token?: string) {
        const headers = new Headers({ "Content-Type": mediaType });
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return fetch(companyUrl + myCompanyPath + "/logo", { method: "PUT", headers, body: new Uint8Array(body) });
    }

    let previousTag: string | undefined;
    for (const [mediaType, image] of [["image/png", png], ["image/jpeg", jpeg], ["image/webp", webp]] as const) {
        const saved = await upload(image, mediaType, owner.token);
        assert.equal(saved.status, 200);
        assert.deepEqual(await saved.json(), { logoUrl: path });
        const downloaded = await request(companyUrl, path, undefined, "GET", undefined,
            new Headers(previousTag ? { "If-None-Match": previousTag } : undefined));
        assert.equal(downloaded.status, 200);
        assert.equal(downloaded.headers.get("Content-Type"), mediaType);
        assert.equal(downloaded.headers.get("X-Content-Type-Options"), "nosniff");
        assert.equal(downloaded.headers.get("Cache-Control"), "public, no-cache");
        assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), image);
        previousTag = downloaded.headers.get("ETag") ?? undefined;
        assert(previousTag);
    }
    assert(previousTag);
    await expectStatus(304, companyUrl, path, undefined, "GET", undefined, new Headers({
        "If-None-Match": previousTag, "Cache-Control": "max-age=0",
    }));
    for (const [profilePath, token] of [[myCompanyPath, owner.token], [`${companiesPath}/${id}`, undefined]] as const) {
        const response = await request(companyUrl, profilePath, token);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).company.logoUrl, path);
    }

    await add(id, recruiter);
    for (const [status, image, mediaType, token] of [
        [401, png, "image/png", undefined],
        [403, png, "image/png", candidate.token],
        [403, png, "image/png", recruiter.token],
        [404, png, "image/png", nonmember.token],
        [400, Buffer.alloc(0), "image/png", owner.token],
        [413, Buffer.alloc(webp.length + 1), "image/webp", owner.token],
        [415, png, "image/svg+xml", owner.token],
        [415, png, "image/jpeg", owner.token],
        [415, Buffer.from("<html>"), "image/png", owner.token],
        [415, png.subarray(0, 16), "image/png", owner.token],
    ] as const) {
        const response = await upload(image, mediaType, token);
        assert.equal(response.status, status, JSON.stringify(await response.json()));
    }
    assert.equal(await company.companyLogo.count({ where: { companyId: id } }), 1);
    const unchanged = await request(companyUrl, path);
    assert.deepEqual(Buffer.from(await unchanged.arrayBuffer()), webp);
});

async function waitForBlockedQuery(db: Prisma.TransactionClient, pattern: string) {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        await db.$executeRaw`SELECT pg_stat_clear_snapshot()`;
        const [{ blocked }] = await db.$queryRaw<{ blocked: boolean }[]>`
            SELECT EXISTS (
                SELECT 1 FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${pattern}
            ) AS blocked
        `;
        if (blocked) return;
        await delay(25);
    }
    assert.fail(`Expected a blocked query matching ${pattern}`);
}

for (const { method, action, changeStatus, editStatus, error } of [
    { method: "PATCH", action: "demotion", changeStatus: 200, editStatus: 403, error: "Company owner access is required" },
    { method: "DELETE", action: "removal", changeStatus: 204, editStatus: 404, error: "Company membership not found" },
]) {
    test(`a profile edit waiting behind owner ${action} rechecks membership before writing`, async () => {
        const id = await ownedCompany();
        await add(id, recruiter, "OWNER");
        const original = await company.company.findUniqueOrThrow({ where: { id } });
        let change: Promise<Response> | undefined;
        let edit: Promise<Response> | undefined;
        try {
            await company.$transaction(async db => {
                // Let member management acquire the company lock, then hold its membership write.
                await db.$queryRaw`
                    SELECT "companyId" FROM "CompanyMember" WHERE "companyId" = ${id}
                    AND "identityUserId" = ${recruiter.id}::uuid FOR UPDATE
                `;
                change = request(companyUrl, `${membersPath(id)}/${recruiter.id}`, owner.token, method,
                    method === "PATCH" ? { role: "RECRUITER" } : undefined);
                await waitForBlockedQuery(db, method === "PATCH" ? "%UPDATE%CompanyMember%" : "%DELETE FROM%CompanyMember%");

                edit = request(companyUrl, myCompanyPath, recruiter.token, "PATCH", { name: "Must not be written" });
                await waitForBlockedQuery(db, '%SELECT id FROM "Company" WHERE id = %FOR UPDATE%');
            }, { timeout: 8000 });
        } finally {
            await Promise.allSettled([change, edit]);
        }
        assert(change && edit);
        const changed = await change;
        assert.equal(changed.status, changeStatus);
        await changed.body?.cancel();
        const edited = await edit;
        assert.equal(edited.status, editStatus);
        assert.deepEqual(await edited.json(), { error });
        assert.deepEqual(await company.company.findUnique({ where: { id } }), original);
    });
}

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

test("Identity email lookup requires the service credential and returns only the active recruiter's UUID", async () => {
    const path = "/internal/recruiters/lookup";
    for (const token of [undefined, owner.token, serviceToken]) {
        await expectStatus(401, identityUrl, path, token, "POST", { email: recruiter.email });
    }
    const found = await request(identityUrl, path, identityLookupToken, "POST", {
        email: ` ${recruiter.email.toUpperCase()} `,
    });
    assert.equal(found.status, 200);
    assert.deepEqual(await found.json(), { id: recruiter.id });
    for (const email of [candidate.email, suspended.email, `${randomUUID()}@example.test`]) {
        const unavailable = await request(identityUrl, path, identityLookupToken, "POST", { email });
        assert.equal(unavailable.status, 404);
        assert.deepEqual(await unavailable.json(), { error: "Recruiter not found" });
    }
    await expectStatus(400, identityUrl, path, identityLookupToken, "POST", { email: "invalid" });
    await expectStatus(400, identityUrl, path, identityLookupToken, "POST", { email: recruiter.email, role: "OWNER" });
    await expectStatus(404, identityUrl, "/auth/recruiters/lookup", undefined, "POST", { email: recruiter.email });
});

test("Identity team lookups are service-scoped and the chat lookup still returns only names", async () => {
    const path = "/internal/recruiters/team-members";
    const userIds = [owner.id.toUpperCase(), owner.id, recruiter.id, randomUUID()];
    for (const token of [undefined, owner.token, serviceToken, identityDisplayNamesToken]) {
        await expectStatus(401, identityUrl, path, token, "POST", { userIds });
    }
    for (const body of [{ userIds: [] }, { userIds: ["invalid"] }, { userIds, email: owner.email }]) {
        await expectStatus(400, identityUrl, path, identityLookupToken, "POST", body);
    }
    const result = await request(identityUrl, path, identityLookupToken, "POST", { userIds });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    const users = [owner, recruiter].map(account => ({ id: account.id, firstName: "Test", lastName: "Member", email: account.email }));
    const { users: found } = await result.json();
    assert.deepEqual(found.sort((a: Account, b: Account) => a.id.localeCompare(b.id)), users.sort((a, b) => a.id.localeCompare(b.id)));
    const chat = await request(identityUrl, "/internal/users/display-names", identityDisplayNamesToken, "POST", { userIds: [owner.id] });
    assert.equal(chat.status, 200);
    assert.deepEqual(await chat.json(), { users: [{ id: owner.id, firstName: "Test", lastName: "Member" }] });
});

test("the team management workflow keeps the member table private and applies membership preconditions", async () => {
    const [lead, member] = await Promise.all([
        register("RECRUITER", { firstName: "Sara", lastName: "Amrani" }),
        register("RECRUITER", { firstName: "Mohamed", lastName: "Ali" }),
    ]);
    const created = await createCompany(lead.token);
    assert.equal(created.status, 201);
    const id = created.data.company.id;
    assert.equal(created.data.membership.role, "OWNER");
    assert.equal(created.data.membership.identityUserId, lead.id);
    const path = membersPath(id);
    const leadPath = `${path}/${lead.id}`;
    const memberPath = `${path}/${member.id}`;
    const list = async (account: Account) => {
        const response = await request(companyUrl, path, account.token);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("Cache-Control"), "no-store");
        return new Map<string, Record<string, unknown>>((await response.json()).members.map(
            (row: { identityUserId: string }) => [row.identityUserId, row],
        ));
    };
    const headers = (tag: string) => new Headers({ "If-Match": tag });
    const leadTag = await myMembershipTag(lead);
    await add(id, member, "RECRUITER", lead);
    const memberTag = await myMembershipTag(member);
    const rows = await list(lead);
    assert.equal(rows.size, 2);
    assert.deepEqual(rows.get(lead.id), {
        companyId: id, identityUserId: lead.id, firstName: "Sara", lastName: "Amrani", email: lead.email,
        role: "OWNER", membershipTag: leadTag, isCurrentUser: true, isProtected: true,
    });
    assert.deepEqual(rows.get(member.id), {
        companyId: id, identityUserId: member.id, firstName: "Mohamed", lastName: "Ali", email: member.email,
        role: "RECRUITER", membershipTag: memberTag, isCurrentUser: false, isProtected: false,
    });
    await expectStatus(401, companyUrl, path);
    await expectStatus(403, companyUrl, path, member.token);
    await expectStatus(404, companyUrl, path, nonmember.token);
    await expectStatus(403, companyUrl, memberPath, member.token, "PATCH", { role: "OWNER" }, headers(memberTag));
    await expectStatus(403, companyUrl, leadPath, member.token, "DELETE", undefined, headers(leadTag));
    await expectStatus(404, companyUrl, memberPath, nonmember.token, "PATCH", { role: "OWNER" }, headers(memberTag));
    await expectStatus(400, companyUrl, memberPath, lead.token, "PATCH", { role: "MANAGER" });
    await expectStatus(400, companyUrl, memberPath, lead.token, "PATCH", { role: "OWNER" }, headers("*"));
    await expectStatus(409, companyUrl, leadPath, lead.token, "PATCH", { role: "RECRUITER" }, headers(leadTag));
    await expectStatus(409, companyUrl, leadPath, lead.token, "DELETE", undefined, headers(leadTag));

    const promoted = await request(companyUrl, memberPath, lead.token, "PATCH", { role: "OWNER" }, headers(memberTag));
    assert.equal(promoted.status, 200);
    assert.deepEqual(await promoted.json(), { companyId: id, identityUserId: member.id, role: "OWNER" });
    const promotedRows = await list(member);
    assert.equal(promotedRows.get(member.id)?.isCurrentUser, true);
    assert.equal(promotedRows.get(member.id)?.isProtected, false);
    assert.equal(promotedRows.get(lead.id)?.isProtected, false);
    await expectStatus(200, companyUrl, memberPath, lead.token, "PATCH", { role: "RECRUITER" }, headers(memberTag));
    assert.equal((await list(lead)).get(lead.id)?.isProtected, true);
    await expectStatus(204, companyUrl, memberPath, lead.token, "DELETE", undefined, headers(memberTag));
    await expectStatus(200, companyUrl, myCompanyPath, member.token);
    await expectStatus(404, companyUrl, lookupPath(id, member.id), serviceToken);

    await add(id, member, "RECRUITER", lead);
    assert.notEqual(await myMembershipTag(member), memberTag);
    await expectStatus(412, companyUrl, memberPath, lead.token, "PATCH", { role: "OWNER" }, headers(memberTag));
    await expectStatus(412, companyUrl, memberPath, lead.token, "DELETE", undefined, headers(memberTag));
    assert.equal((await list(lead)).get(member.id)?.role, "RECRUITER");
});

test("member lookup handles missing Identity records and fails closed when the lookup is unavailable", async () => {
    const id = await ownedCompany();
    const unknownUserId = randomUUID();
    await company.companyMember.create({ data: { companyId: id, identityUserId: unknownUserId, role: "RECRUITER" } });
    const response = await request(companyUrl, membersPath(id), owner.token);
    assert.equal(response.status, 200);
    const { members } = await response.json();
    const missing = members.find((member: { identityUserId: string }) => member.identityUserId === unknownUserId);
    assert.deepEqual(missing, {
        companyId: id, identityUserId: unknownUserId, role: "RECRUITER", firstName: null, lastName: null, email: null,
        isCurrentUser: false, isProtected: false, membershipTag: missing.membershipTag,
    });

    process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = "incorrect-test-credential";
    try {
        const unavailable = await request(companyUrl, membersPath(id), owner.token);
        assert.equal(unavailable.status, 503);
        assert.deepEqual(await unavailable.json(), { error: "Identity recruiter lookup unavailable" });
    } finally {
        process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN = identityLookupToken;
    }
});

test("team listing batches Identity data and rechecks ownership after the lookup", async () => {
    const id = await ownedCompany();
    await add(id, recruiter, "OWNER");
    const batches: string[][] = [];
    const proxy = await listen(createServer(async (req, res) => {
        try {
            assert.equal(req.method, "POST");
            assert.equal(req.url, "/internal/recruiters/team-members");
            let body = "";
            for await (const chunk of req) body += chunk;
            batches.push(JSON.parse(body).userIds);
            const upstream = await request(identityUrl, req.url, identityLookupToken, "POST", JSON.parse(body));
            const metadata = await upstream.text();
            await expectStatus(200, companyUrl, `${membersPath(id)}/${recruiter.id}`, owner.token, "PATCH", { role: "RECRUITER" });
            res.writeHead(upstream.status, { "Content-Type": "application/json" }).end(metadata);
        } catch {
            res.writeHead(500).end();
        }
    }));
    process.env.IDENTITY_SERVICE_URL = proxy;
    try {
        const response = await request(companyUrl, membersPath(id), recruiter.token);
        assert.equal(response.status, 403);
        assert.deepEqual(await response.json(), { error: "Company owner access is required" });
        assert.deepEqual(batches, [[owner.id, recruiter.id].sort()]);
    } finally {
        process.env.IDENTITY_SERVICE_URL = identityUrl;
    }
});

test("creation and listing expose only invitation metadata until the intended recruiter accepts", async () => {
    const id = await ownedCompany();
    const existing = await company.company.findUniqueOrThrow({ where: { id } });
    const invitation = await invite(` ${recruiter.email.toUpperCase()} `);
    assert.deepEqual(invitation, {
        id: invitation.id, companyId: id, companyName: existing.name, status: "PENDING",
        createdAt: invitation.createdAt, expiresAt: invitation.expiresAt, respondedAt: null,
    });
    assert.equal(Date.parse(invitation.expiresAt) - Date.parse(invitation.createdAt), 7 * 24 * 60 * 60 * 1000);
    assert.equal(await company.companyMember.count({ where: { identityUserId: recruiter.id } }), 0);

    for (const [path, account] of [[companyInvitationsPath, owner], [invitationsPath + "/me", recruiter]] as const) {
        const result = await request(companyUrl, path, account.token);
        assert.equal(result.status, 200);
        assert.deepEqual(await result.json(), { invitations: [invitation] });
    }
    const unrelated = await request(companyUrl, invitationsPath + "/me", nonmember.token);
    assert.deepEqual(await unrelated.json(), { invitations: [] });
    await expectStatus(404, companyUrl, invitationAction(invitation.id, "accept"), owner.token, "PATCH");
    await expectStatus(404, companyUrl, invitationAction(invitation.id, "decline"), nonmember.token, "PATCH");
    await expectStatus(401, companyUrl, invitationAction(invitation.id, "accept"), undefined, "PATCH");
    await expectStatus(403, companyUrl, invitationAction(invitation.id, "accept"), candidate.token, "PATCH");
    await expectStatus(400, companyUrl, invitationAction("not-a-uuid", "accept"), recruiter.token, "PATCH");

    const accepted = await request(companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
    assert.equal(accepted.status, 200);
    const { invitation: updated } = await accepted.json();
    assert.ok(Date.parse(updated.respondedAt));
    assert.deepEqual(updated, { ...invitation, status: "ACCEPTED", respondedAt: updated.respondedAt });
    assert.deepEqual(await company.companyMember.findUnique({ where: { identityUserId: recruiter.id },
        select: { companyId: true, identityUserId: true, role: true } }), {
        companyId: id, identityUserId: recruiter.id, role: "RECRUITER",
    });
    assert.deepEqual(await company.companyMember.findUnique({ where: { identityUserId: owner.id },
        select: { companyId: true, identityUserId: true, role: true } }), {
        companyId: id, identityUserId: owner.id, role: "OWNER",
    });
    await expectStatus(409, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
});

test("a pending email invitation resolves once after Identity verifies the address", async () => {
    const id = await ownedCompany();
    const email = `${randomUUID()}@example.test`;
    const pending = await invite(email);
    const eventCount = () => company.membershipOutbox.count({
        where: { eventType: "CompanyInvitationCreated", payload: { path: ["invitationId"], equals: pending.id } },
    });
    assert.equal(await eventCount(), 0);
    const account = await register("RECRUITER");
    await identity.user.update({ where: { id: account.id }, data: { email } });
    const list = async () => (await request(companyUrl, invitationsPath + "/me", account.token)).json();
    assert.deepEqual(await list(), { invitations: [] });
    assert.equal(await eventCount(), 0);
    await identity.user.update({ where: { id: account.id }, data: { emailVerifiedAt: new Date() } });
    await Promise.all([list(), list()]);
    assert.deepEqual(await list(), { invitations: [pending] });
    assert.equal(await eventCount(), 1);
    await expectStatus(200, companyUrl, invitationAction(pending.id, "accept"), account.token, "PATCH");
    assert.equal((await company.companyMember.findUniqueOrThrow({ where: { identityUserId: account.id } })).companyId, id);
});

test("unavailable recipients and duplicates return the same generic conflict, including concurrent requests", async () => {
    const id = await ownedCompany();
    const duplicate = await Promise.all([1, 2].map(() =>
        request(companyUrl, companyInvitationsPath, owner.token, "POST", { email: recruiter.email })));
    assert.deepEqual(duplicate.map(result => result.status).sort(), [201, 409]);
    const { invitation } = await duplicate.find(result => result.status === 201)!.json();
    const conflict = { error: "Invitation could not be created" };
    assert.deepEqual(await duplicate.find(result => result.status === 409)!.json(), conflict);
    assert.equal(await company.companyInvitation.count({ where: { companyId: id, recruiterUserId: recruiter.id } }), 1);
    await assert.rejects(company.companyInvitation.create({ data: {
        companyId: id, recruiterUserId: recruiter.id, invitedByUserId: owner.id, expiresAt: new Date(invitation.expiresAt),
    } }), { code: "P2002" });
    for (const email of [candidate.email, suspended.email, owner.email]) {
        const result = await request(companyUrl, companyInvitationsPath, owner.token, "POST", { email });
        assert.equal(result.status, 409);
        assert.deepEqual(await result.json(), conflict);
    }
    for (const body of [{}, { email: "invalid" }, { email: recruiter.email, role: "OWNER" }]) {
        await expectStatus(400, companyUrl, companyInvitationsPath, owner.token, "POST", body);
    }
    await expectStatus(401, companyUrl, companyInvitationsPath, undefined, "POST", { email: recruiter.email });
    await expectStatus(403, companyUrl, companyInvitationsPath, candidate.token, "POST", { email: recruiter.email });
    await expectStatus(200, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
    await expectStatus(403, companyUrl, companyInvitationsPath, recruiter.token);
    const member = await request(companyUrl, companyInvitationsPath, owner.token, "POST", { email: recruiter.email });
    assert.equal(member.status, 409);
    assert.deepEqual(await member.json(), conflict);
});

test("concurrent company creation and invitation acceptance give the recruiter exactly one membership", async () => {
    const invitingCompanyId = await ownedCompany();
    const invitation = await invite(recruiter.email);
    const name = `Concurrent onboarding ${randomUUID()}`;
    const [created, accepted] = await Promise.all([
        createCompany(recruiter.token, { ...companyProfile, name }),
        request(companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH"),
    ]);
    await accepted.body?.cancel();

    const memberships = await company.companyMember.findMany({ where: { identityUserId: recruiter.id } });
    assert.equal(memberships.length, 1);
    const stored = await company.companyInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    const newCompanyCount = await company.company.count({ where: { name } });

    if (created.status === 201) {
        assert.equal(accepted.status, 409);
        assert.equal(stored.status, "CANCELLED");
        assert.equal(newCompanyCount, 1);
        assert.equal(memberships[0].companyId, created.data.company.id);
        assert.equal(memberships[0].role, "OWNER");
    } else {
        assert.equal(created.status, 409);
        assert.equal(accepted.status, 200);
        assert.equal(stored.status, "ACCEPTED");
        assert.equal(newCompanyCount, 0);
        assert.equal(memberships[0].companyId, invitingCompanyId);
        assert.equal(memberships[0].role, "RECRUITER");
    }
});

test("recipients can decline and any current owner can cancel without creating membership", async () => {
    const id = await ownedCompany();
    await add(id, nonmember, "OWNER");
    const first = await invite(recruiter.email);
    const declined = await request(companyUrl, invitationAction(first.id, "decline"), recruiter.token, "PATCH");
    assert.equal(declined.status, 200);
    assert.equal((await declined.json()).invitation.status, "DECLINED");
    const second = await invite(recruiter.email);
    await expectStatus(404, companyUrl, invitationAction(second.id, "cancel"), recruiter.token, "PATCH");
    const cancelled = await request(companyUrl, invitationAction(second.id, "cancel"), nonmember.token, "PATCH");
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).invitation.status, "CANCELLED");
    await expectStatus(409, companyUrl, invitationAction(second.id, "accept"), recruiter.token, "PATCH");
    assert.equal(await company.companyMember.count({ where: { identityUserId: recruiter.id } }), 0);
});

async function makeExpired(id: string) {
    const expiresAt = new Date(Date.now() - 1000);
    await company.companyInvitation.update({ where: { id }, data: {
        createdAt: new Date(expiresAt.getTime() - 7 * 24 * 60 * 60 * 1000), expiresAt,
    } });
}

test("overdue invitations cannot be acted on and do not block reinviting", async () => {
    await ownedCompany();
    const old = await invite(recruiter.email);
    await makeExpired(old.id);
    const list = await request(companyUrl, invitationsPath + "/me", recruiter.token);
    assert.equal((await list.json()).invitations[0].status, "EXPIRED");
    for (const action of ["accept", "decline"] as const) {
        await expectStatus(410, companyUrl, invitationAction(old.id, action), recruiter.token, "PATCH");
    }
    await expectStatus(410, companyUrl, invitationAction(old.id, "cancel"), owner.token, "PATCH");
    const fresh = await invite(recruiter.email);
    assert.notEqual(fresh.id, old.id);
    assert.deepEqual(await company.companyInvitation.findUnique({
        where: { id: old.id }, select: { status: true, respondedAt: true },
    }), { status: "EXPIRED", respondedAt: null });
});

test("the pending filter returns only live invitations within the caller's scope", async () => {
    await ownedCompany();
    const declined = await invite(recruiter.email);
    await expectStatus(200, companyUrl, invitationAction(declined.id, "decline"), recruiter.token, "PATCH");
    const expired = await invite(recruiter.email);
    await makeExpired(expired.id);
    const pending = await invite(recruiter.email);
    const overdue = await invite(nonmember.email);
    await makeExpired(overdue.id);
    const otherOwner = await register("RECRUITER");
    await bootstrap(await newCompany(), otherOwner.id);
    const otherPending = await invite(nonmember.email, otherOwner);

    for (const [path, actor, invitations] of [
        [companyInvitationsPath, owner, [pending]],
        [companyInvitationsPath, otherOwner, [otherPending]],
        [invitationsPath + "/me", recruiter, [pending]],
        [invitationsPath + "/me", nonmember, [otherPending]],
    ] as const) {
        const response = await request(companyUrl, path + "?status=PENDING", actor.token);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { invitations });
    }
    await expectStatus(400, companyUrl, companyInvitationsPath + "?status=EXPIRED", owner.token);
    await expectStatus(400, companyUrl, invitationsPath + "/me?status=PENDING&status=PENDING", recruiter.token);
    await expectStatus(200, companyUrl, invitationAction(pending.id, "accept"), recruiter.token, "PATCH");
    await expectStatus(403, companyUrl, companyInvitationsPath + "?status=PENDING", recruiter.token);
    const empty = await request(companyUrl, companyInvitationsPath + "?status=PENDING", owner.token);
    assert.deepEqual(await empty.json(), { invitations: [] });
});

test("acceptance rechecks live Identity eligibility after a recruiter has been invited", async () => {
    await ownedCompany();
    const invitation = await invite(recruiter.email);
    await identity.user.update({ where: { id: recruiter.id }, data: { status: "SUSPENDED" } });
    try {
        await expectStatus(404, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
        assert.equal(await company.companyMember.count({ where: { identityUserId: recruiter.id } }), 0);
        assert.equal((await company.companyInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "PENDING");
    } finally {
        await identity.user.update({ where: { id: recruiter.id }, data: { status: "ACTIVE" } });
    }
    await expectStatus(200, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
});

test("a membership insert failure rolls back invitation acceptance", async () => {
    const id = await ownedCompany();
    await company.company.update({ where: { id }, data: { name: "Invitation acceptance rollback fixture" } });
    const invitation = await invite(recruiter.email);
    await company.$executeRaw`CREATE FUNCTION reject_invitation_membership() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF EXISTS (SELECT 1 FROM "Company" WHERE id = NEW."companyId" AND name = 'Invitation acceptance rollback fixture') THEN
                RAISE EXCEPTION 'Test invitation membership failure';
            END IF;
            RETURN NEW;
        END;
    $$`;
    try {
        await company.$executeRaw`
            CREATE TRIGGER reject_invitation_membership BEFORE INSERT ON "CompanyMember"
            FOR EACH ROW EXECUTE FUNCTION reject_invitation_membership()
        `;
        await expectStatus(500, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
        assert.equal(await company.companyMember.count({ where: { identityUserId: recruiter.id } }), 0);
        assert.deepEqual(await company.companyInvitation.findUnique({
            where: { id: invitation.id }, select: { status: true, respondedAt: true },
        }), { status: "PENDING", respondedAt: null });
    } finally {
        await company.$executeRaw`DROP TRIGGER IF EXISTS reject_invitation_membership ON "CompanyMember"`;
        await company.$executeRaw`DROP FUNCTION reject_invitation_membership()`;
    }
    await expectStatus(200, companyUrl, invitationAction(invitation.id, "accept"), recruiter.token, "PATCH");
});

for (const acquisition of ["company creation", "operator bootstrap", "acceptance"] as const) {
    test(`${acquisition} cancels live invitations and preserves overdue invitations as expired`, async () => {
        await ownedCompany();
        const second = await newCompany();
        await bootstrap(second, nonmember.id);
        const live = await invite(recruiter.email);
        const expired = await invite(recruiter.email, nonmember);
        await makeExpired(expired.id);
        let companyId: number;
        if (acquisition === "company creation") {
            const created = await createCompany(recruiter.token);
            assert.equal(created.status, 201);
            companyId = created.data.company.id;
        } else if (acquisition === "operator bootstrap") {
            companyId = await newCompany();
            await bootstrap(companyId, recruiter.id);
        } else {
            companyId = live.companyId;
            await expectStatus(200, companyUrl, invitationAction(live.id, "accept"), recruiter.token, "PATCH");
        }
        assert.deepEqual(await company.companyMember.findUnique({ where: { identityUserId: recruiter.id },
            select: { companyId: true, identityUserId: true, role: true } }), {
            companyId, identityUserId: recruiter.id, role: acquisition === "acceptance" ? "RECRUITER" : "OWNER",
        });
        assert.deepEqual(await company.companyInvitation.findUnique({
            where: { id: expired.id }, select: { status: true, respondedAt: true },
        }), { status: "EXPIRED", respondedAt: null });
        assert.equal((await company.companyInvitation.findUniqueOrThrow({ where: { id: live.id } })).status,
            acquisition === "acceptance" ? "ACCEPTED" : "CANCELLED");
    });
}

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
    assert.deepEqual(await response.json(), { members: [{
        companyId: id, identityUserId: owner.id, role: "OWNER", membershipTag: await myMembershipTag(owner),
        firstName: "Test", lastName: "Member", email: owner.email, isCurrentUser: true, isProtected: true,
    }] });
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
    const recruiterMembership = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } });
    assert.deepEqual(await member.json(), {
        companyId: id, identityUserId: recruiter.id, role: "RECRUITER", canRecruit: true,
        membershipId: recruiterMembership.membershipId, eligibleForAssignmentBackfill: false,
    });
    const ownerMembership = await request(companyUrl, lookupPath(id, owner.id), serviceToken);
    assert.equal(ownerMembership.status, 200);
    const ownerRecord = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: owner.id } });
    assert.deepEqual(await ownerMembership.json(), {
        companyId: id, identityUserId: owner.id, role: "OWNER", canRecruit: true,
        membershipId: ownerRecord.membershipId, eligibleForAssignmentBackfill: false,
    });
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
    await expectStatus(403, companyUrl, companyInvitationsPath, recruiter.token, "POST", { email: nonmember.email });
    await expectStatus(403, companyUrl, `${path}/${recruiter.id}`, recruiter.token, "PATCH", { role: "OWNER" });
    await expectStatus(403, companyUrl, `${path}/${owner.id}`, recruiter.token, "DELETE");
    await expectStatus(404, companyUrl, path, nonmember.token, "GET", undefined, new Headers({ "x-user-id": owner.id }));
});

test("owner authority is scoped to the requested company", async () => {
    const id = await newCompany();
    await bootstrap(id, recruiter.id);
    const path = membersPath(id);
    await expectStatus(404, companyUrl, path, owner.token);
    await expectStatus(404, companyUrl, companyInvitationsPath, owner.token, "POST", { email: nonmember.email });
    await expectStatus(404, companyUrl, `${path}/${recruiter.id}`, owner.token, "PATCH", { role: "RECRUITER" });
    await expectStatus(404, companyUrl, `${path}/${recruiter.id}`, owner.token, "DELETE");
    await expectStatus(404, companyUrl, lookupPath(id, nonmember.id), serviceToken);
});

test("the removed direct membership POST returns 404 and cannot bypass recruiter consent", async () => {
    const id = await ownedCompany();
    const response = await request(companyUrl, membersPath(id), owner.token, "POST", { identityUserId: recruiter.id, role: "OWNER" });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: "not_found" });
    assert.equal(await company.companyMember.count({ where: { identityUserId: recruiter.id } }), 0);
});

test("members of either role cannot be invited to a second company or bootstrapped there", async () => {
    const first = await ownedCompany();
    const second = await newCompany();
    await bootstrap(second, nonmember.id);
    await add(first, recruiter);

    for (const account of [owner, recruiter]) {
        const response = await request(companyUrl, companyInvitationsPath, nonmember.token, "POST", { email: account.email });
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), { error: "Invitation could not be created" });
    }

    const empty = await newCompany();
    await assert.rejects(bootstrap(empty, owner.id), { code: 1, stderr: /Recruiter already belongs to another company/ });
    await assert.rejects(bootstrap(empty, recruiter.id), { code: 1, stderr: /Recruiter already belongs to another company/ });
    assert.equal(await company.companyMember.count({ where: { companyId: empty } }), 0);

    await expectStatus(204, companyUrl, `${membersPath(first)}/${recruiter.id}`, owner.token, "DELETE");
    await expectStatus(404, companyUrl, companyLookupPath(recruiter.id), serviceToken);
    await add(second, recruiter, "RECRUITER", nonmember);
});

test("concurrent acceptance for two companies creates exactly one membership and cancels the other invitation", async () => {
    const first = await ownedCompany();
    const second = await newCompany();
    await bootstrap(second, nonmember.id);

    const invitations = [await invite(recruiter.email), await invite(recruiter.email, nonmember)];
    await expectStatus(404, companyUrl, invitationAction(invitations[0].id, "cancel"), nonmember.token, "PATCH");
    const requests: Promise<Response>[] = [];
    try {
        await company.$transaction(async db => {
            await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${recruiter.id}::text, 0))`;
            for (const { id } of invitations) {
                requests.push(request(companyUrl, invitationAction(id, "accept"), recruiter.token, "PATCH"));
            }
            const deadline = Date.now() + 3000;
            while (Date.now() < deadline) {
                const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
                    SELECT count(*)::int AS waiting FROM pg_locks
                    WHERE locktype = 'advisory' AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
                `;
                if (waiting === 2) return;
                await delay(25);
            }
            assert.fail("Expected both acceptance requests to wait on the recipient lock");
        });
    } finally {
        await Promise.allSettled(requests);
    }
    const responses = await Promise.all(requests);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const { invitation: created } = await responses.find(response => response.status === 200)!.json();
    assert.equal(created.status, "ACCEPTED");
    assert.deepEqual(await responses.find(response => response.status === 409)!.json(), { error: "Invitation is no longer pending" });
    assert.deepEqual(await company.companyMember.findMany({ where: { identityUserId: recruiter.id },
        select: { companyId: true, identityUserId: true, role: true } }), [
        { companyId: created.companyId, identityUserId: recruiter.id, role: "RECRUITER" },
    ]);
    const competitor = invitations.find(invitation => invitation.id !== created.id)!;
    assert.equal((await company.companyInvitation.findUniqueOrThrow({ where: { id: competitor.id } })).status, "CANCELLED");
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

test("the last owner can delete the company and former members can onboard again with the same JWTs", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const other = await register("RECRUITER");
    const otherId = await newCompany();
    await bootstrap(otherId, other.id);
    const invitation = await invite(nonmember.email);
    const otherInvitation = await invite(nonmember.email, other);
    const job = await company.job.create({ data: {
        companyId: id, title: `Deleted company ${randomUUID()}`, location: "Rabat", description: "Job", workMode: "HYBRID",
    } });
    await company.companyLogo.create({ data: { companyId: id, mediaType: "image/png", content: new Uint8Array([1]) } });
    const original = await company.companyMember.findMany({ where: { companyId: id } });
    const tag = await myMembershipTag(owner);
    const headers = () => new Headers({ "If-Match": tag });
    await expectStatus(401, companyUrl, myCompanyPath, undefined, "DELETE", undefined, headers());
    await expectStatus(401, companyUrl, myCompanyPath, "a.b.c", "DELETE", undefined, headers());
    await expectStatus(403, companyUrl, myCompanyPath, candidate.token, "DELETE", undefined, headers());
    await expectStatus(403, companyUrl, myCompanyPath, recruiter.token, "DELETE");
    await expectStatus(428, companyUrl, myCompanyPath, owner.token, "DELETE");
    await expectStatus(400, companyUrl, myCompanyPath, owner.token, "DELETE", undefined, new Headers({ "If-Match": "*" }));

    const deleted = await request(companyUrl, myCompanyPath, owner.token, "DELETE", undefined, headers());
    assert.equal(deleted.status, 204);
    assert.equal(await deleted.text(), "");
    const row = await company.company.findUniqueOrThrow({ where: { id } });
    assert(row.deletedAt);
    assert.equal(await company.companyMember.count({ where: { companyId: id } }), 0);
    for (const member of original) {
        const departure = await company.membershipDeparture.findUniqueOrThrow({ where: { membershipId: member.membershipId } });
        assert.equal(departure.actorUserId, owner.id);
        assert.deepEqual(departure.departedAt, row.deletedAt);
        assert.equal(await company.membershipOutbox.count({ where: { membershipId: member.membershipId, deliveredAt: null } }), 1);
    }
    await expectStatus(404, companyUrl, myCompanyPath, owner.token, "DELETE", undefined, headers());

    for (const account of [owner, recruiter]) {
        await expectStatus(200, companyUrl, myCompanyPath, account.token);
        await expectStatus(404, companyUrl, membersPath(id), account.token);
        await expectStatus(404, companyUrl, companyInvitationsPath, account.token);
        await expectStatus(404, companyUrl, companyLookupPath(account.id), serviceToken);
        await expectStatus(404, companyUrl, lookupPath(id, account.id), serviceToken);
        await expectStatus(200, identityUrl, "/auth/me", account.token);
    }
    await expectStatus(404, companyUrl, `${companiesPath}/${id}`);
    await expectStatus(404, companyUrl, `${companiesPath}/${id}/logo`);
    await expectStatus(404, companyUrl, `/api/company-jobs/jobs/${job.id}`);
    await expectStatus(404, companyUrl, `/internal/companies/${id}/jobs`, serviceToken);
    await expectStatus(404, companyUrl, `/internal/companies/${id}/jobs/${job.id}`, serviceToken);
    const list = await request(companyUrl, `/api/company-jobs/jobs?search=${encodeURIComponent(job.title)}`);
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), { page: 1, limit: 10, skip: 0, total: 0, totalPages: 0, jobs: [] });
    assert.deepEqual(await company.job.findUnique({ where: { id: job.id } }), job);
    assert.equal(await company.companyLogo.count({ where: { companyId: id } }), 1);
    const cancelled = await company.companyInvitation.findUniqueOrThrow({ where: { id: invitation.id } });
    assert.equal(cancelled.status, "CANCELLED");
    assert.deepEqual(cancelled.respondedAt, row.deletedAt);
    await expectStatus(409, companyUrl, invitationAction(invitation.id, "accept"), nonmember.token, "PATCH");
    const pending = await request(companyUrl, invitationsPath + "/me?status=PENDING", nonmember.token);
    assert.deepEqual(await pending.json(), { invitations: [otherInvitation] });

    await expectStatus(200, companyUrl, `${companiesPath}/${otherId}`);
    await expectStatus(200, companyUrl, myCompanyPath, other.token);
    assert.equal((await createCompany(owner.token)).status, 201);
    await expectStatus(412, companyUrl, myCompanyPath, owner.token, "DELETE", undefined, headers());
    await expectStatus(200, companyUrl, myCompanyPath, owner.token);
    await add(otherId, recruiter, "RECRUITER", other);
});

test("overlapping deletion, invitation acceptance and membership changes leave no live access", async () => {
    const id = await ownedCompany();
    await add(id, recruiter, "OWNER");
    const invitation = await invite(nonmember.email);
    const tag = await myMembershipTag(owner);
    const responses = await Promise.all([
        request(companyUrl, myCompanyPath, owner.token, "DELETE", undefined, new Headers({ "If-Match": tag })),
        request(companyUrl, myCompanyPath, owner.token, "DELETE", undefined, new Headers({ "If-Match": tag })),
        request(companyUrl, invitationAction(invitation.id, "accept"), nonmember.token, "PATCH"),
        request(companyUrl, `${membersPath(id)}/${recruiter.id}`, owner.token, "PATCH", { role: "RECRUITER" }),
    ]);
    await Promise.all(responses.map(response => response.body?.cancel()));
    const [first, second, accepted, changed] = responses;
    assert.deepEqual([first.status, second.status].sort(), [204, 404]);
    assert([200, 409].includes(accepted.status));
    assert([200, 404].includes(changed.status));
    assert.equal(await company.companyMember.count({ where: { companyId: id } }), 0);
    assert.equal(await company.companyInvitation.count({ where: { companyId: id, status: "PENDING" } }), 0);
    assert.equal(await company.membershipDeparture.count({ where: { companyId: id } }), accepted.ok ? 3 : 2);
});

test("voluntary departure records one event, keeps Identity, and allows joining another company", async () => {
    const first = await ownedCompany();
    const second = await newCompany();
    await bootstrap(second, nonmember.id);
    await add(first, recruiter);
    const original = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } });
    const tag = await myMembershipTag(recruiter);
    await expectStatus(428, companyUrl, myCompanyPath + "/membership", recruiter.token, "DELETE");
    for (const response of await Promise.all([leave(recruiter, tag), leave(recruiter, tag)])) {
        assert.equal(response.status, 204);
    }
    const departure = await company.membershipDeparture.findUniqueOrThrow({ where: { membershipId: original.membershipId } });
    const event = await company.membershipOutbox.findUniqueOrThrow({ where: { membershipId: original.membershipId } });
    assert.deepEqual(departure, {
        membershipId: original.membershipId, companyId: first, identityUserId: recruiter.id,
        actorUserId: recruiter.id, role: "RECRUITER", departedAt: departure.departedAt,
    });
    assert.equal(event.eventType, "MembershipEnded");
    assert.deepEqual(event.payload, { ...departure, departedAt: departure.departedAt.toISOString() });
    assert.equal(event.deliveredAt, null);
    assert.equal(await identity.user.count({ where: { id: recruiter.id } }), 1);
    await expectStatus(200, companyUrl, myCompanyPath, recruiter.token);
    await add(second, recruiter, "RECRUITER", nonmember);
    const current = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } });
    assert.notEqual(current.membershipId, original.membershipId);
    assert.equal(current.companyId, second);
    assert.equal((await leave(recruiter, tag)).status, 412);
    assert.equal((await leave(owner, await myMembershipTag(owner))).status, 409);
    assert.equal(await company.membershipDeparture.count({ where: { identityUserId: owner.id } }), 0);
});

test("owner departure and saved preconditions cannot remove a later same-company membership", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const tag = await myMembershipTag(recruiter);
    const old = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } });
    const path = `${membersPath(id)}/${recruiter.id}`;
    const headers = new Headers({ "If-Match": tag });
    await expectStatus(204, companyUrl, path, owner.token, "DELETE", undefined, headers);
    const departure = await company.membershipDeparture.findUniqueOrThrow({ where: { membershipId: old.membershipId } });
    assert.equal(departure.actorUserId, owner.id);
    assert.equal(await company.membershipOutbox.count({ where: { membershipId: old.membershipId } }), 1);
    await add(id, recruiter);
    await expectStatus(412, companyUrl, path, owner.token, "DELETE", undefined, headers);
    assert.equal((await leave(recruiter, tag)).status, 412);
    assert.notEqual((await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } })).membershipId, old.membershipId);
});

test("outbox failure rolls back membership removal, company deletion and invitation cancellation", async () => {
    const id = await ownedCompany();
    await add(id, recruiter);
    const original = await company.companyMember.findUniqueOrThrow({ where: { identityUserId: recruiter.id } });
    const tag = await myMembershipTag(recruiter);
    const ownerTag = await myMembershipTag(owner);
    const invitation = await invite(nonmember.email);
    await company.$executeRaw`
        CREATE FUNCTION reject_test_departure_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'Test outbox insertion failure';
        END;
        $$`;
    try {
        await company.$executeRaw`
            CREATE TRIGGER reject_test_departure_outbox BEFORE INSERT ON "MembershipOutbox"
            FOR EACH ROW EXECUTE FUNCTION reject_test_departure_outbox()
        `;
        const before = await company.membershipOutbox.count();
        await expectStatus(500, companyUrl, membersPath(id) + "/" + recruiter.id, owner.token, "DELETE");
        await expectStatus(500, companyUrl, companyInvitationsPath, owner.token, "POST", { email: (await register("RECRUITER")).email });
        assert.equal(await company.companyInvitation.count({ where: { companyId: id } }), 2);
        assert.equal(await company.membershipOutbox.count(), before);
        const failed = await leave(recruiter, tag);
        assert.equal(failed.status, 500);
        await failed.body?.cancel();
        const deletion = await request(companyUrl, myCompanyPath, owner.token, "DELETE", undefined, new Headers({ "If-Match": ownerTag }));
        assert.equal(deletion.status, 500);
        assert.deepEqual(await deletion.json(), { error: "Internal server error" });
        assert.equal((await company.company.findUniqueOrThrow({ where: { id } })).deletedAt, null);
        assert.equal((await company.companyInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "PENDING");
        assert.equal(await company.companyMember.count({ where: { companyId: id } }), 2);
        assert.deepEqual(await company.companyMember.findUnique({ where: { identityUserId: recruiter.id } }), original);
        assert.equal(await company.membershipDeparture.count({ where: { membershipId: original.membershipId } }), 0);
        assert.equal(await company.membershipOutbox.count({ where: { membershipId: original.membershipId } }), 0);
    } finally {
        await company.$executeRaw`DROP TRIGGER IF EXISTS reject_test_departure_outbox ON "MembershipOutbox"`;
        await company.$executeRaw`DROP FUNCTION reject_test_departure_outbox()`;
    }
    assert.equal((await leave(recruiter, tag)).status, 204);
});
