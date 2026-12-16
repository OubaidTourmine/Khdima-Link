import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { JobType as PrismaJobType } from "../src/generated/prisma/enums.js";
import { JOB_TYPES } from "../src/modules/jobs/job-validation.js";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:5432/company_jobs_test";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PUBLIC_KEY_B64 = (publicKey.export({ type: "spki", format: "der" }) as Buffer).toString("base64");
const DEFAULT_USER_ID = "11111111-1111-4111-8111-111111111111";

function makeToken(identityUserId = DEFAULT_USER_ID, role = "RECRUITER") {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "EdDSA", typ: "JWT" })}.${encode({
        sub: identityUserId, role, jti: randomUUID(), iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600, iss: "hireflow-identity",
    })}`;
    return `${unsigned}.${sign(null, Buffer.from(unsigned), privateKey).toString("base64url")}`;
}

const { prisma } = await import("../src/lib/prisma.js");
const { default: app } = await import("../src/app.js");

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";
interface MemoryJob {
    id: number;
    companyId: number;
    title: string;
    location: string;
    workMode: "REMOTE" | "HYBRID" | "ONSITE";
    jobType: "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERNSHIP";
    status: Status;
    description: string;
    responsibilities: string[];
    requirements: string[];
    skills: string[];
    createdAt: Date;
    updatedAt: Date;
}
type QueryRecord = Record<string, any>;

const existingJobDescriptor = Object.getOwnPropertyDescriptor(prisma, "job");
const existingCompanyDescriptor = Object.getOwnPropertyDescriptor(prisma, "company");
const existingCompanyMemberDescriptor = Object.getOwnPropertyDescriptor(prisma, "companyMember");
const companies = new Set([1, 2]);
const jobs = new Map<number, MemoryJob>();
const memberships = new Map<string, { companyId: number; role: "OWNER" | "RECRUITER" }>();
let nextJobId = 1;
let server: Server | undefined;
let baseUrl = "";

function matches(job: MemoryJob, where: QueryRecord): boolean {
    if (where.id !== undefined && job.id !== where.id) return false;
    if (where.companyId !== undefined && job.companyId !== where.companyId) return false;

    if (where.status !== undefined) {
        if (typeof where.status === "string" && job.status !== where.status) return false;
        if (Array.isArray(where.status.in) && !where.status.in.includes(job.status)) return false;
    }

    if (where.title?.contains !== undefined) {
        const title = String(where.title.contains);
        if (where.title.mode === "insensitive") {
            if (!job.title.toLocaleLowerCase().includes(title.toLocaleLowerCase())) return false;
        } else if (!job.title.includes(title)) {
            return false;
        }
    }

    return true;
}

function projectJob(job: MemoryJob, select?: QueryRecord): MemoryJob | Record<string, unknown> {
    if (!select) {
        return { ...job, responsibilities: [...job.responsibilities], requirements: [...job.requirements], skills: [...job.skills] };
    }
    return Object.fromEntries(Object.entries(select).filter(([, included]) => included).map(([key]) => [key, job[key as keyof MemoryJob]]));
}

const companyDelegate = {
    async findUnique({ where }: QueryRecord) {
        return companies.has(where.id) ? { id: where.id } : null;
    },
};

const companyMemberDelegate = {
    async findUnique({ where }: QueryRecord) {
        const member = memberships.get(where.identityUserId);
        return member ? { identityUserId: where.identityUserId, ...member } : null;
    },
};

const jobDelegate = {
    async create({ data }: QueryRecord) {
        const job: MemoryJob = {
            id: nextJobId++,
            companyId: data.companyId,
            title: data.title,
            location: data.location,
            workMode: data.workMode,
            jobType: data.jobType ?? "FULL_TIME",
            status: data.status ?? "PUBLISHED",
            description: data.description,
            responsibilities: [...data.responsibilities],
            requirements: [...data.requirements],
            skills: data.skills ?? [],
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        jobs.set(job.id, job);
        return projectJob(job) as MemoryJob;
    },
    async findFirst({ where }: QueryRecord) {
        const job = jobs.get(where.id);
        return job && matches(job, where) ? projectJob(job) : null;
    },
    async findMany({ where, orderBy, skip, take, select }: QueryRecord) {
        const rows = [...jobs.values()].filter((job) => matches(job, where));
        const orderings = orderBy as Array<Record<string, "asc" | "desc">>;
        rows.sort((left, right) => {
            for (const ordering of orderings) {
                const [field, direction] = Object.entries(ordering)[0] ?? [];
                const a = left[field as keyof MemoryJob];
                const b = right[field as keyof MemoryJob];
                const comparison = typeof a === "string" && typeof b === "string"
                    ? a.localeCompare(b)
                    : Number(a) - Number(b);
                if (comparison !== 0) return direction === "desc" ? -comparison : comparison;
            }
            return 0;
        });
        return rows.slice(skip, skip + take).map((job) => projectJob(job, select));
    },
    async count({ where }: QueryRecord) {
        return [...jobs.values()].filter((job) => matches(job, where)).length;
    },
    async updateMany({ where, data }: QueryRecord) {
        let count = 0;
        for (const job of jobs.values()) {
            if (matches(job, where)) {
                Object.assign(job, data, { updatedAt: new Date() });
                count += 1;
            }
        }
        return { count };
    },
    async deleteMany({ where }: QueryRecord) {
        let count = 0;
        for (const [id, job] of jobs) {
            if (matches(job, where)) {
                jobs.delete(id);
                count += 1;
            }
        }
        return { count };
    },
};

Object.defineProperty(prisma, "company", { configurable: true, writable: true, value: companyDelegate });
Object.defineProperty(prisma, "companyMember", { configurable: true, writable: true, value: companyMemberDelegate });
Object.defineProperty(prisma, "job", { configurable: true, writable: true, value: jobDelegate });

const API = "/api/company-jobs/recruiter/jobs";
const recruiterHeaders = { authorization: `Bearer ${makeToken()}` };
const createBody = {
    title: "Backend Engineer",
    location: "Casablanca",
    workMode: "HYBRID",
    jobType: "FULL_TIME",
    description: "Build and maintain backend services.",
    responsibilities: ["Design APIs", "Review code"],
    requirements: ["TypeScript experience", "PostgreSQL experience"],
};

function seedJob(overrides: Partial<MemoryJob> = {}): MemoryJob {
    const id = nextJobId++;
    const job: MemoryJob = {
        id,
        companyId: 1,
        title: `Job ${id}`,
        location: "Casablanca",
        workMode: "HYBRID",
        jobType: "FULL_TIME",
        status: "DRAFT",
        description: "A job description.",
        responsibilities: ["Own APIs"],
        requirements: ["TypeScript"],
        skills: [],
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        ...overrides,
    };
    jobs.set(id, job);
    return job;
}

function authHeaders(overrides: Record<string, string | undefined> = {}): Record<string, string> {
    const result: Record<string, string> = { ...recruiterHeaders };
    const identityUserId = overrides["x-user-id"] ?? DEFAULT_USER_ID;
    const role = overrides["x-user-role"] ?? "RECRUITER";
    result.authorization = `Bearer ${makeToken(identityUserId, role)}`;
    if (Object.hasOwn(overrides, "x-user-id") && overrides["x-user-id"] === undefined) delete result.authorization;
    if (Object.hasOwn(overrides, "x-user-role") && overrides["x-user-role"] === undefined) delete result.authorization;
    for (const [key, value] of Object.entries(overrides)) {
        if (key === "x-user-id" || key === "x-user-role") continue;
        if (value === undefined) delete result[key];
        else result[key] = value;
    }
    return result;
}

function callApi(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = authHeaders(),
) {
    const requestHeaders = { ...headers };
    const requestInit: RequestInit = { method, headers: requestHeaders };
    if (body !== undefined) {
        requestHeaders["content-type"] = "application/json";
        requestInit.body = JSON.stringify(body);
    }
    return fetch(`${baseUrl}${path}`, requestInit);
}

function callRawApi(method: string, path: string, body: string, headers: Record<string, string> = authHeaders()) {
    return fetch(`${baseUrl}${path}`, {
        method,
        headers: { ...headers, "content-type": "application/json" },
        body,
    });
}

before(async () => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(() => {
    jobs.clear();
    companies.clear();
    companies.add(1);
    companies.add(2);
    memberships.clear();
    memberships.set(DEFAULT_USER_ID, { companyId: 1, role: "OWNER" });
    nextJobId = 1;
});

after(async () => {
    if (server?.listening) {
        await new Promise<void>((resolve, reject) => {
            server?.close((error) => error ? reject(error) : resolve());
        });
    }
    if (existingCompanyDescriptor) Object.defineProperty(prisma, "company", existingCompanyDescriptor);
    else Reflect.deleteProperty(prisma, "company");
    if (existingCompanyMemberDescriptor) Object.defineProperty(prisma, "companyMember", existingCompanyMemberDescriptor);
    else Reflect.deleteProperty(prisma, "companyMember");
    if (existingJobDescriptor) Object.defineProperty(prisma, "job", existingJobDescriptor);
    else Reflect.deleteProperty(prisma, "job");
    await prisma.$disconnect();
});

test("creates a DRAFT job and returns the recruiter DTO", async () => {
    const response = await callApi("POST", API, createBody);
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.status, "DRAFT");
    assert.equal(result.companyId, 1);
    assert.deepEqual(result.responsibilities, createBody.responsibilities);
    assert.deepEqual(result.requirements, createBody.requirements);
    assert.equal(result.jobType, "FULL_TIME");
    assert.equal(typeof result.createdAt, "string");
    assert.equal(typeof result.updatedAt, "string");
    assert.equal(new Date(result.createdAt).toISOString(), result.createdAt);
    assert.equal(new Date(result.updatedAt).toISOString(), result.updatedAt);
});

test("jobType validation values match the generated Prisma enum", () => {
    assert.deepEqual([...JOB_TYPES].sort(), Object.values(PrismaJobType).sort());
});

test("gets one company job with distinct responsibilities and requirements; foreign jobs are hidden", async () => {
    const own = seedJob({ responsibilities: ["Plan releases"], requirements: ["Prisma"] });
    const foreign = seedJob({ companyId: 2 });

    const response = await callApi("GET", `${API}/${own.id}`);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.responsibilities, ["Plan releases"]);
    assert.deepEqual(result.requirements, ["Prisma"]);
    assert.equal(result.jobType, "FULL_TIME");
    assert.equal(new Date(result.createdAt).toISOString(), result.createdAt);
    assert.equal(new Date(result.updatedAt).toISOString(), result.updatedAt);

    assert.equal((await callApi("GET", `${API}/${foreign.id}`)).status, 404);
    assert.equal((await callApi("GET", `${API}/9999`)).status, 404);
});

test("lists company jobs with search, status, pagination, ordering, and empty metadata", async () => {
    seedJob({ title: "Zulu Backend", status: "DRAFT" });
    seedJob({ title: "Alpha Backend", status: "PUBLISHED" });
    seedJob({ title: "Alpha Designer", status: "CLOSED" });
    seedJob({ companyId: 2, title: "Foreign Backend", status: "DRAFT" });

    let response = await callApi("GET", API);
    assert.equal(response.status, 200);
    let result = await response.json();
    assert.deepEqual(result.data.map((job: MemoryJob) => job.title), ["Zulu Backend", "Alpha Backend", "Alpha Designer"]);
    assert.deepEqual(result.meta, { page: 1, limit: 10, total: 3, totalPages: 1 });

    response = await callApi("GET", `${API}?q=bAcKeNd&sort=title&order=asc`);
    result = await response.json();
    assert.deepEqual(result.data.map((job: MemoryJob) => job.title), ["Alpha Backend", "Zulu Backend"]);
    assert.equal(result.meta.total, 2);

    response = await callApi("GET", `${API}?status=DRAFT`);
    result = await response.json();
    assert.deepEqual(result.data.map((job: MemoryJob) => job.title), ["Zulu Backend"]);
    assert.equal(result.data[0].jobType, "FULL_TIME");
    assert.equal(typeof result.data[0].createdAt, "string");
    assert.equal(typeof result.data[0].updatedAt, "string");

    response = await callApi("GET", `${API}?sort=id&order=asc&page=2&limit=1`);
    result = await response.json();
    assert.deepEqual(result.data.map((job: MemoryJob) => job.id), [2]);
    assert.deepEqual(result.meta, { page: 2, limit: 1, total: 3, totalPages: 3 });

    const older = seedJob({ title: "Older", createdAt: new Date("2025-01-01T00:00:00.000Z"), updatedAt: new Date("2025-01-01T00:00:00.000Z") });
    const newer = seedJob({ title: "Newer", createdAt: new Date("2027-01-01T00:00:00.000Z"), updatedAt: new Date("2027-01-02T00:00:00.000Z") });
    response = await callApi("GET", `${API}?sort=createdAt&order=desc`);
    result = await response.json();
    assert.equal(result.data[0].id, newer.id);
    response = await callApi("GET", `${API}?sort=updatedAt&order=desc`);
    result = await response.json();
    assert.equal(result.data[0].id, newer.id);

    response = await callApi("GET", `${API}?q=no-such-title`);
    result = await response.json();
    assert.deepEqual(result, { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } });
});

test("edits DRAFT and PUBLISHED jobs, but rejects CLOSED jobs", async () => {
    for (const status of ["DRAFT", "PUBLISHED"] as const) {
        const job = seedJob({ status });
        const response = await callApi("PATCH", `${API}/${job.id}`, { title: `Updated ${status}` });
        assert.equal(response.status, 200);
        const result = await response.json();
        assert.equal(result.title, `Updated ${status}`);
        assert.equal(result.status, status);
    }

    const typed = seedJob({ status: "DRAFT" });
    const typeResponse = await callApi("PATCH", `${API}/${typed.id}`, { jobType: "CONTRACT" });
    assert.equal(typeResponse.status, 200);
    assert.equal((await typeResponse.json()).jobType, "CONTRACT");

    const closed = seedJob({ status: "CLOSED" });
    const response = await callApi("PATCH", `${API}/${closed.id}`, { title: "Cannot edit" });
    assert.equal(response.status, 409);
});

test("publishes, closes, and reopens through the allowed lifecycle", async () => {
    const job = seedJob({ status: "DRAFT" });
    for (const [action, expected] of [["publish", "PUBLISHED"], ["close", "CLOSED"], ["reopen", "PUBLISHED"]] as const) {
        const response = await callApi("POST", `${API}/${job.id}/${action}`);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).status, expected);
    }
});

test("deletes DRAFT jobs with an empty 204 response", async () => {
    const job = seedJob({ status: "DRAFT" });
    const response = await callApi("DELETE", `${API}/${job.id}`);
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
    assert.equal(jobs.has(job.id), false);
});

test("rejects invalid create and patch bodies, IDs, and list query values", async () => {
    const invalidCreateBodies: unknown[] = [
        {},
        { ...createBody, title: "   " },
        { ...createBody, location: "   " },
        { ...createBody, description: "   " },
        { ...createBody, responsibilities: [] },
        { ...createBody, requirements: [] },
        { ...createBody, responsibilities: ["   "] },
        { ...createBody, requirements: ["   "] },
        { ...createBody, status: "DRAFT" },
        { ...createBody, jobType: "Full-time" },
        { ...createBody, companyId: 2 },
        { ...createBody, createdAt: "2026-01-01" },
        ...["On-site", "on-site", "Full-time", "full-time"].map((workMode) => ({ ...createBody, workMode })),
    ];
    for (const body of invalidCreateBodies) {
        assert.equal((await callApi("POST", API, body)).status, 400);
    }
    const { jobType: _jobType, ...missingJobType } = createBody;
    assert.equal((await callApi("POST", API, missingJobType)).status, 400);
    assert.equal((await callApi("PATCH", `${API}/${seedJob().id}`, { jobType: "Full-time" })).status, 400);

    const job = seedJob();
    assert.equal((await callApi("PATCH", `${API}/${job.id}`, {})).status, 400);
    for (const path of [`${API}/0`, `${API}/abc`]) {
        assert.equal((await callApi("GET", path)).status, 400);
    }
    assert.equal((await callApi("GET", `${API}/2147483648`)).status, 400);

    for (const query of [
        "?limit=51", "?page=0", "?status=draft", "?sort=invalid", "?order=up",
    ]) {
        assert.equal((await callApi("GET", `${API}${query}`)).status, 400, query);
    }
});

test("serves health and returns clear body-parser errors", async () => {
    const health = await callApi("GET", "/health", undefined, {});
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok", service: "company-jobs" });

    const malformed = await callRawApi("POST", API, "{\"title\":");
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: "Invalid JSON body" });

    const oversized = await callRawApi("POST", API, JSON.stringify({ payload: "x".repeat(1024 * 1024) }));
    assert.equal(oversized.status, 413);
    assert.deepEqual(await oversized.json(), { error: "Payload too large" });
});

test("enforces verified recruiter identity and uses the single CompanyMember company", async () => {
    assert.equal((await callApi("GET", API, undefined, {})).status, 401);
    assert.equal((await callApi("GET", API, undefined, authHeaders({ "x-user-role": "CANDIDATE" }))).status, 403);
    assert.equal((await callApi("GET", API, undefined, authHeaders({ "x-user-id": "not-a-uuid" }))).status, 401);

    const noMembershipId = "22222222-2222-4222-8222-222222222222";
    const noMembership = await callApi("GET", API, undefined, authHeaders({ "x-user-id": noMembershipId }));
    assert.equal(noMembership.status, 403);
    assert.deepEqual(await noMembership.json(), { error: "Forbidden" });

    seedJob({ companyId: 1, title: "Identity scoped company job" });
    seedJob({ companyId: 2, title: "Other company job" });
    const spoofed = await callApi("GET", API, undefined, authHeaders({ "x-company-id": "2" }));
    assert.equal(spoofed.status, 200);
    assert.deepEqual((await spoofed.json()).data.map((job: MemoryJob) => job.title), ["Identity scoped company job"]);

    const created = await callApi("POST", API, createBody, authHeaders({ "x-company-id": "2" }));
    assert.equal(created.status, 201);
    assert.equal((await created.json()).companyId, 1);
});

test("returns 404 for foreign and missing jobs across get, edit, lifecycle, and delete", async () => {
    const foreign = seedJob({ companyId: 2, status: "DRAFT" });
    const paths: Array<[string, string, unknown?]> = [
        ["GET", `/${foreign.id}`],
        ["PATCH", `/${foreign.id}`, { title: "Try edit" }],
        ["POST", `/${foreign.id}/publish`],
        ["POST", `/${foreign.id}/close`],
        ["POST", `/${foreign.id}/reopen`],
        ["DELETE", `/${foreign.id}`],
        ["GET", "/9999"],
        ["PATCH", "/9999", { title: "Try edit" }],
        ["POST", "/9999/publish"],
        ["POST", "/9999/close"],
        ["POST", "/9999/reopen"],
        ["DELETE", "/9999"],
    ];
    for (const [method, path, body] of paths) {
        assert.equal((await callApi(method, `${API}${path}`, body)).status, 404, `${method} ${path}`);
    }
});

test("rejects every invalid lifecycle transition and blocks deletion of visible jobs", async () => {
    const invalidTransitions: Array<[Status, "publish" | "close" | "reopen"]> = [
        ["PUBLISHED", "publish"], ["CLOSED", "publish"],
        ["DRAFT", "close"], ["CLOSED", "close"],
        ["DRAFT", "reopen"], ["PUBLISHED", "reopen"],
    ];
    for (const [status, action] of invalidTransitions) {
        const job = seedJob({ status });
        const response = await callApi("POST", `${API}/${job.id}/${action}`);
        assert.equal(response.status, 409, `${action} on ${status}`);
    }

    for (const status of ["PUBLISHED", "CLOSED"] as const) {
        const job = seedJob({ status });
        const response = await callApi("DELETE", `${API}/${job.id}`);
        assert.equal(response.status, 409);
        assert.match((await response.json()).error, /close it instead of deleting/);
    }
});

test("concurrent duplicate publish requests allow only one transition", async () => {
    const job = seedJob({ status: "DRAFT" });
    const responses = await Promise.all([
        callApi("POST", `${API}/${job.id}/publish`),
        callApi("POST", `${API}/${job.id}/publish`),
    ]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
});
