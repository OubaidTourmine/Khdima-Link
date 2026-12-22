import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { SignJWT } from "jose";

const databaseUrl = process.env.HIRING_TEST_DATABASE_URL;
assert(databaseUrl, "Set HIRING_TEST_DATABASE_URL to a disposable, migrated Hiring database");
let databaseName = "";
try {
    databaseName = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ""));
} catch {
    assert.fail("HIRING_TEST_DATABASE_URL must be a valid PostgreSQL URL whose database name contains 'test'");
}
assert(databaseName.toLowerCase().includes("test"), "Refusing to run Hiring CV tests: database name must contain 'test'");
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = "development";
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
const storageOriginalCwd = process.cwd();
const storageDirectory = join("uploads", "cvs");
const pdfBytes = Buffer.from("%PDF-1.4\n% HireFlow CV fixture\n%%EOF\n");
const ownedCvIds: number[] = [];
const ownedApplicationIds: number[] = [];
const ownedCandidateUserIds = new Set<string>();
let baselineFiles: string[] = [];
let tempDirectory: string;
let app: (typeof import("../src/app.js")) ["default"];
let prisma: (typeof import("../src/lib/prisma.js")) ["prisma"];
let server: Server | undefined;
let baseUrl: string;
let tokenA: string;
let tokenB: string;
let recruiterToken: string;
let candidateA: string;
let candidateB: string;
let recruiterId: string;
let jobsServer: Server;
const jobsInternalToken = randomUUID();
const testOptions = { timeout: 20_000 };

async function signToken(id: string, role: "CANDIDATE" | "RECRUITER") {
    return new SignJWT({ role }).setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
        .setIssuer("hireflow-identity").setSubject(id).setJti(randomUUID())
        .setIssuedAt().setExpirationTime("15m").sign(privateKey);
}

function auth(token?: string) {
    return token ? { Authorization: `Bearer ${token}` } : {};
}

function http(path: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}${path}`, { ...init, signal: AbortSignal.timeout(5_000) });
}

async function upload(token: string, filename = "resume.pdf", bytes = pdfBytes, field = "file") {
    const form = new FormData();
    form.append(field, new Blob([bytes]), filename);
    return http("/api/cvs", { method: "POST", headers: auth(token), body: form });
}

async function uploadedCv(response: Response) {
    const body = await response.json() as { id: number };
    if (response.status === 201) ownedCvIds.push(body.id);
    return body;
}

async function storagePath(id: number) {
    const row = await prisma.cV.findUniqueOrThrow({ where: { id } });
    return join(storageDirectory, row.storageKey);
}

async function addApplication(cvId: number, userId: string) {
    const row = await prisma.application.create({ data: {
        candidateUserId: userId, jobId: 2000000000 + ownedApplicationIds.length + 1,
        cvId, status: "UNDER_REVIEW",
    } });
    ownedApplicationIds.push(row.id);
    return row.id;
}

async function cvRequest(path: string, method = "GET", token?: string) {
    return http(path, { method, headers: auth(token) });
}

async function close(serverToClose: Server | undefined) {
    if (!serverToClose?.listening) return;
    serverToClose.closeAllConnections();
    await new Promise<void>((resolve, reject) => serverToClose.close(error => error ? reject(error) : resolve()));
}

before(async () => {
    candidateA = randomUUID(); candidateB = randomUUID(); recruiterId = randomUUID();
    ownedCandidateUserIds.add(candidateA); ownedCandidateUserIds.add(candidateB);
    tokenA = await signToken(candidateA, "CANDIDATE");
    tokenB = await signToken(candidateB, "CANDIDATE");
    recruiterToken = await signToken(recruiterId, "RECRUITER");
    process.env.COMPANY_JOBS_INTERNAL_TOKEN = jobsInternalToken;
    jobsServer = createServer((request, response) => {
        const path = new URL(request.url ?? "/", "http://localhost").pathname;
        response.setHeader("Content-Type", "application/json");
        if (request.headers.authorization !== `Bearer ${jobsInternalToken}`) {
            response.writeHead(401).end();
        } else if (/^\/internal\/recruiters\//.test(path)) {
            response.writeHead(200).end(JSON.stringify({ companyId: 77 }));
        } else if (/^\/internal\/companies\/77\/jobs\/\d+$/.test(path)) {
            const jobId = Number(path.split("/").pop());
            response.writeHead(200).end(JSON.stringify({ id: jobId, companyId: 77 }));
        } else if (/^\/internal\/companies\/77\/recruiters\//.test(path)) {
            const userId = path.split("/").pop();
            response.writeHead(200).end(JSON.stringify({ companyId: 77, identityUserId: userId, role: "RECRUITER", canRecruit: true }));
        } else {
            response.writeHead(404).end();
        }
    });
    jobsServer.listen(0, "127.0.0.1");
    await once(jobsServer, "listening");
    const jobsAddress = jobsServer.address();
    assert(jobsAddress && typeof jobsAddress === "object");
    process.env.JOBS_SERVICE_URL = `http://127.0.0.1:${jobsAddress.port}`;
    ({ prisma } = await import("../src/lib/prisma.js"));
    ({ default: app } = await import("../src/app.js"));
    tempDirectory = await mkdtemp(join(tmpdir(), "hiring-candidate-cvs-"));
    process.chdir(tempDirectory);
    await mkdir(storageDirectory, { recursive: true });
    baselineFiles = await readdir(storageDirectory);
    server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
}, { timeout: 10_000 });

beforeEach(async () => {
    candidateA = randomUUID(); candidateB = randomUUID(); recruiterId = randomUUID();
    ownedCandidateUserIds.add(candidateA); ownedCandidateUserIds.add(candidateB);
    tokenA = await signToken(candidateA, "CANDIDATE");
    tokenB = await signToken(candidateB, "CANDIDATE");
    recruiterToken = await signToken(recruiterId, "RECRUITER");
});

after(async () => {
    try {
        await close(server);
        await close(jobsServer);
    } finally {
        try {
            const candidateIds = [...ownedCandidateUserIds];
            const candidateCvs = candidateIds.length
                ? await prisma.cV.findMany({ where: { candidateUserId: { in: candidateIds } }, select: { id: true } })
                : [];
            const cleanupCvIds = [...new Set([...ownedCvIds, ...candidateCvs.map(cv => cv.id)])];
            if (ownedApplicationIds.length || candidateIds.length || cleanupCvIds.length) {
                await prisma.application.deleteMany({ where: {
                    OR: [
                        ...(ownedApplicationIds.length ? [{ id: { in: ownedApplicationIds } }] : []),
                        ...(candidateIds.length ? [{ candidateUserId: { in: candidateIds } }] : []),
                        ...(cleanupCvIds.length ? [{ cvId: { in: cleanupCvIds } }] : []),
                    ],
                } });
            }
            if (cleanupCvIds.length) await prisma.cV.deleteMany({ where: { id: { in: cleanupCvIds } } });
        } finally {
            try {
                const currentFiles = await readdir(storageDirectory).catch(() => []);
                await Promise.all(currentFiles.filter(name => !baselineFiles.includes(name)).map(name => rm(join(storageDirectory, name), { force: true })));
                const afterFiles = await readdir(storageDirectory).catch(() => []);
                assert.deepEqual(afterFiles.sort(), baselineFiles.sort(), "CV route tests must leave uploads/cvs unchanged");
            } finally {
                process.chdir(storageOriginalCwd);
                await Promise.all([prisma.$disconnect(), rm(tempDirectory, { recursive: true, force: true })]);
            }
        }
    }
}, { timeout: 20_000 });

test("upload accepts a PDF and returns the complete additive response shape", testOptions, async () => {
    const response = await upload(tokenA);
    assert.equal(response.status, 201);
    const body = await uploadedCv(response) as Record<string, unknown>;
    assert.equal(body.filename, "resume.pdf");
    assert.equal(body.sizeBytes, pdfBytes.length);
    assert.equal(body.isDefault, false);
    assert.equal(body.mimeType, "application/pdf");
    assert.equal(typeof body.uploadedAt, "string");
    assert.equal(typeof body.updatedAt, "string");
    const stored = await prisma.cV.findUniqueOrThrow({ where: { id: body.id as number } });
    assert.match(stored.storageKey, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/);
    assert.deepEqual(await readFile(await storagePath(stored.id)), pdfBytes);
});

test("upload errors return the exact client responses", testOptions, async () => {
    const noFile = await http("/api/cvs", { method: "POST", headers: auth(tokenA) });
    assert.equal(noFile.status, 400); assert.deepEqual(await noFile.json(), { error: "A PDF file is required" });
    const wrongField = await upload(tokenA, "resume.pdf", pdfBytes, "cv");
    assert.equal(wrongField.status, 400); assert.deepEqual(await wrongField.json(), { error: "Upload exactly one file in the 'file' field" });
    const form = new FormData(); form.append("file", new Blob([pdfBytes]), "a.pdf"); form.append("file", new Blob([pdfBytes]), "b.pdf");
    const two = await http("/api/cvs", { method: "POST", headers: auth(tokenA), body: form });
    assert.equal(two.status, 400); assert.deepEqual(await two.json(), { error: "Upload exactly one file in the 'file' field" });
    const empty = await upload(tokenA, "empty.pdf", Buffer.alloc(0));
    assert.equal(empty.status, 400); assert.deepEqual(await empty.json(), { error: "The file is empty" });
    const text = await upload(tokenA, "not-really.pdf", Buffer.from("not pdf"));
    assert.equal(text.status, 415); assert.deepEqual(await text.json(), { error: "Only PDF files are allowed" });
    const tooLarge = await upload(tokenA, "large.pdf", Buffer.concat([Buffer.from("%PDF-"), Buffer.alloc(5 * 1024 * 1024 - 4)]));
    assert.equal(tooLarge.status, 413); assert.deepEqual(await tooLarge.json(), { error: "CV must be 5 MB or smaller" });
    assert.equal((await uploadedCv(await upload(tokenA, "valid.txt"))).id > 0, true);
    const files = await readdir(storageDirectory);
    const savedIds = await prisma.cV.findMany({ where: { id: { in: ownedCvIds } }, select: { storageKey: true } });
    for (const row of savedIds) assert(files.includes(row.storageKey));
});

test("upload filenames are sanitized and capped while storage names stay generated UUIDs", testOptions, async () => {
    const traversal = await upload(tokenA, "../../etc/passwd.pdf");
    assert.equal(traversal.status, 201);
    const traversalBody = await uploadedCv(traversal);
    assert.equal(traversalBody.filename, "passwd.pdf");
    const long = await upload(tokenA, `${"a".repeat(296)}.pdf`);
    assert.equal(long.status, 201);
    const longBody = await uploadedCv(long);
    assert.equal((longBody.filename as string).length, 150);
    assert((longBody.filename as string).endsWith(".pdf"));
    assert.match((await prisma.cV.findUniqueOrThrow({ where: { id: longBody.id } })).storageKey, /^[0-9a-f-]{36}\.pdf$/);
});

test("CV limit is five active rows and deleting one permits another upload", testOptions, async () => {
    const firstFive: number[] = [];
    for (let i = 0; i < 5; i++) {
        const response = await upload(tokenA, `limit-${i}.pdf`);
        assert.equal(response.status, 201);
        firstFive.push((await uploadedCv(response)).id);
    }
    const sixth = await upload(tokenA, "sixth.pdf");
    assert.equal(sixth.status, 409);
    assert.deepEqual(await sixth.json(), { error: "CV limit reached (5). Delete a CV before uploading a new one." });
    assert.equal((await cvRequest(`/api/cvs/${firstFive[0]}`, "DELETE", tokenA)).status, 204);
    const seventh = await upload(tokenA, "after-delete.pdf");
    assert.equal(seventh.status, 201);
    const seventhBody = await uploadedCv(seventh);
    const linked = firstFive[1]!;
    await addApplication(linked, candidateA);
    assert.equal((await cvRequest(`/api/cvs/${linked}`, "DELETE", tokenA)).status, 204);
    const afterSoftDelete = await upload(tokenA, "after-soft-delete.pdf");
    assert.equal(afterSoftDelete.status, 201);
    await uploadedCv(afterSoftDelete);
});

test("list isolates owners, sorts newest first, and includes PDF metadata", testOptions, async () => {
    const a1 = await uploadedCv(await upload(tokenA, "old.pdf"));
    const a2 = await uploadedCv(await upload(tokenA, "new.pdf"));
    const b = await uploadedCv(await upload(tokenB, "other.pdf"));
    const row1 = await prisma.cV.findUniqueOrThrow({ where: { id: a1.id } });
    await prisma.cV.update({ where: { id: a1.id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    const response = await cvRequest("/api/cvs", "GET", tokenA);
    assert.equal(response.status, 200);
    const list = await response.json() as Array<Record<string, unknown>>;
    assert.deepEqual(list.map(item => item.id), [a2.id, a1.id]);
    assert(list.every(item => item.mimeType === "application/pdf" && typeof item.uploadedAt === "string"));
    assert.deepEqual(Object.keys(list[0]!).sort(), ["filename", "id", "isDefault", "mimeType", "sizeBytes", "uploadedAt"].sort());
    assert(!list.some(item => item.id === b.id));
    const soft = await prisma.cV.create({ data: { candidateUserId: candidateA, filename: "deleted.pdf", storageKey: `${randomUUID()}.pdf`, sizeBytes: pdfBytes.length, deletedAt: new Date() } });
    ownedCvIds.push(soft.id);
    assert(!(await (await cvRequest("/api/cvs", "GET", tokenA)).json() as Array<{ id: number }>).some(item => item.id === soft.id));
    assert(row1.createdAt instanceof Date);
});

test("download enforces ownership and emits safe headers and identical PDF bytes", testOptions, async () => {
    const created = await uploadedCv(await upload(tokenA, "quoted-\"é.pdf"));
    const path = await storagePath(created.id);
    const downloaded = await cvRequest(`/api/cvs/${created.id}/download`, "GET", tokenA);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.headers.get("Content-Type"), "application/pdf");
    assert.equal(downloaded.headers.get("Content-Disposition"), 'attachment; filename="quoted-.pdf"; filename*=UTF-8\'\'quoted-%C3%A9.pdf');
    assert.equal(downloaded.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(downloaded.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), await readFile(path));
    const inline = await cvRequest(`/api/cvs/${created.id}/download?inline=1`, "GET", tokenA);
    assert.match(inline.headers.get("Content-Disposition") ?? "", /^inline;/);
    const forbiddenOwner = await cvRequest(`/api/cvs/${created.id}/download`, "GET", tokenB);
    const missing = await cvRequest("/api/cvs/999999/download", "GET", tokenA);
    assert.equal(forbiddenOwner.status, 404); assert.equal(missing.status, 404);
    assert.deepEqual(await forbiddenOwner.json(), await missing.json());
    for (const id of ["abc", "-1"]) assert.equal((await cvRequest(`/api/cvs/${id}/download`, "GET", tokenA)).status, 400);
    await rm(path);
    const gone = await cvRequest(`/api/cvs/${created.id}/download`, "GET", tokenA);
    assert.equal(gone.status, 404); assert.deepEqual(await gone.json(), { error: "CV file not found" });
});

test("hard delete removes the row and file; ownership and repeat deletion are hidden", testOptions, async () => {
    const cv = await uploadedCv(await upload(tokenA, "delete-me.pdf"));
    const path = await storagePath(cv.id);
    assert.equal((await cvRequest(`/api/cvs/${cv.id}`, "DELETE", tokenA)).status, 204);
    assert.equal(await prisma.cV.findUnique({ where: { id: cv.id } }), null);
    await assert.rejects(readFile(path));
    assert.equal((await cvRequest(`/api/cvs/${cv.id}`, "DELETE", tokenA)).status, 404);
    const other = await uploadedCv(await upload(tokenA, "other-owned.pdf"));
    assert.equal((await cvRequest(`/api/cvs/${other.id}`, "DELETE", tokenB)).status, 404);
    assert((await prisma.cV.findUnique({ where: { id: other.id } })) !== null);
    assert.deepEqual(await readFile(await storagePath(other.id)), pdfBytes);
    assert.equal((await cvRequest("/api/cvs/abc", "DELETE", tokenA)).status, 400);
    assert.equal((await cvRequest("/api/cvs/-1", "DELETE", tokenA)).status, 400);
});

test("referenced delete soft-deletes while existing application reads persist and new application is rejected", testOptions, async () => {
    const cv = await uploadedCv(await upload(tokenA, "referenced.pdf"));
    const path = await storagePath(cv.id);
    const applicationId = await addApplication(cv.id, candidateA);
    assert.equal((await cvRequest(`/api/cvs/${cv.id}`, "DELETE", tokenA)).status, 204);
    const row = await prisma.cV.findUniqueOrThrow({ where: { id: cv.id } });
    assert(row.deletedAt instanceof Date);
    assert.deepEqual(await readFile(path), pdfBytes);
    assert.equal(await prisma.application.count({ where: { id: applicationId, cvId: cv.id } }), 1);
    const recruiterRead = await cvRequest(`/api/recruiter/applications/${applicationId}`, "GET", recruiterToken);
    assert.equal(recruiterRead.status, 200);
    assert.deepEqual((await recruiterRead.json() as { cv: unknown }).cv, { id: cv.id, filename: "referenced.pdf", sizeBytes: pdfBytes.length });
    const listing = await cvRequest("/api/cvs", "GET", tokenA);
    assert(!(await listing.json() as Array<{ id: number }>).some(item => item.id === cv.id));
    assert.equal((await cvRequest(`/api/cvs/${cv.id}/download`, "GET", tokenA)).status, 404);
    const oldApplication = await cvRequest("/api/applications/me", "GET", tokenA);
    assert.equal(oldApplication.status, 200);
    const apps = (await oldApplication.json() as { applications: Array<Record<string, unknown>> }).applications;
    assert(apps.some(item => item.id === applicationId));
    const newApplication = await http("/api/applications", {
        method: "POST", headers: { ...auth(tokenA), "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: 211, cvId: cv.id }),
    });
    assert.equal(newApplication.status, 404);
    assert.deepEqual(await newApplication.json(), { error: "CV not found or does not belong to candidate" });
});

test("parallel deletes produce one success and one not-found", testOptions, async () => {
    const cv = await uploadedCv(await upload(tokenA, "race.pdf"));
    const results = await Promise.all([
        cvRequest(`/api/cvs/${cv.id}`, "DELETE", tokenA),
        cvRequest(`/api/cvs/${cv.id}`, "DELETE", tokenA),
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), [204, 404]);
});

test("every CV route rejects missing, invalid, and recruiter credentials", testOptions, async () => {
    const existing = await uploadedCv(await upload(tokenA, "auth.pdf"));
    const routes: Array<[string, string, { method?: string; body?: BodyInit }?]> = [
        ["/api/cvs", "GET"], ["/api/cvs", "POST"], ["/api/cvs/999999/download", "GET"], ["/api/cvs/999999", "DELETE"],
    ];
    for (const [path, method, options] of routes) {
        for (const credential of [undefined, "garbage", recruiterToken]) {
            const response = await http(path, { method, headers: auth(credential), ...(options ?? {}) });
            assert.equal(response.status, credential === recruiterToken ? 403 : 401, `${method} ${path}`);
        }
    }
    assert((await prisma.cV.findUnique({ where: { id: existing.id } })) !== null);
});
