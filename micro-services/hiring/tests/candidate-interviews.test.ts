import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: { interview: { findMany: mocks.findMany, findFirst: mocks.findFirst, count: mocks.count } },
}));

import app from "../src/app.js";

const candidateUserId = "10000000-0000-4000-8000-000000000001";
const otherCandidateId = "20000000-0000-4000-8000-000000000002";
const fixtures = [
  {
    id: 10, applicationId: 110, status: "SCHEDULED", startsAt: new Date("2026-06-10T17:00:00.000Z"),
    durationMinutes: 45, timezone: "PST (UTC-8)", format: "VIDEO", meetingUrl: "https://meet.example.test/10", location: "stale location",
    application: { candidateUserId, jobTitle: "Backend Engineer", companyName: "Northwind", candidateName: "Taylor" },
  },
  {
    id: 11, applicationId: 111, status: "SCHEDULED", startsAt: new Date("2026-06-12T18:00:00.000Z"),
    durationMinutes: 30, timezone: "EST", format: "IN_PERSON", meetingUrl: "https://stale.example.test", location: "Office 5",
    application: { candidateUserId, jobTitle: "Platform Engineer", companyName: "Contoso", candidateName: "Taylor" },
  },
  {
    id: 12, applicationId: 112, status: "COMPLETED", startsAt: new Date("2026-05-15T15:00:00.000Z"),
    durationMinutes: 60, timezone: "GMT", format: "VIDEO", meetingUrl: "https://meet.example.test/12", location: null,
    application: { candidateUserId, jobTitle: "SRE", companyName: "Fabrikam", candidateName: "Taylor" },
  },
  {
    id: 13, applicationId: 113, status: "COMPLETED", startsAt: new Date("2026-05-10T15:00:00.000Z"),
    durationMinutes: 30, timezone: "CET", format: "IN_PERSON", meetingUrl: "https://stale.example.test", location: "HQ",
    application: { candidateUserId, jobTitle: "DB Engineer", companyName: "Adventure Works", candidateName: "Taylor" },
  },
];

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  mocks.findMany.mockImplementation(async (args: { where: { status: string; application: { candidateUserId: string } }; orderBy: Array<Record<string, "asc" | "desc">> }) => {
    const rows = fixtures.filter((row) => row.status === args.where.status && row.application.candidateUserId === args.where.application.candidateUserId);
    const direction = args.orderBy[0]?.startsAt === "desc" ? -1 : 1;
    return rows.sort((a, b) => direction * (a.startsAt.getTime() - b.startsAt.getTime()) || a.id - b.id);
  });
  mocks.findFirst.mockImplementation(async (args: { where: { id: number; application: { candidateUserId: string } } }) =>
    fixtures.find((row) => row.id === args.where.id && row.application.candidateUserId === args.where.application.candidateUserId) ?? null,
  );
  mocks.count.mockImplementation(async (args: { where: { status: string; application: { candidateUserId: string } } }) =>
    fixtures.filter((row) => row.status === args.where.status && row.application.candidateUserId === args.where.application.candidateUserId).length,
  );
  await new Promise<void>((resolve, reject) => {
    server = createServer(app);
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not bind test server");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  vi.clearAllMocks();
});

function candidateHeaders(userId = candidateUserId, role = "CANDIDATE"): HeadersInit {
  return identityHeaders(userId, role);
}

describe("candidate interview endpoints", () => {
  it("requires candidate identity and role", async () => {
    const missing = await fetch(`${baseUrl}/api/interviews/me`, { headers: { "x-user-role": "CANDIDATE" } });
    expect(missing.status).toBe(401);
    const invalid = await fetch(`${baseUrl}/api/interviews/me`, { headers: candidateHeaders("not-a-uuid") });
    expect(invalid.status).toBe(401);
    const recruiter = await fetch(`${baseUrl}/api/interviews/me`, { headers: candidateHeaders(candidateUserId, "RECRUITER") });
    expect(recruiter.status).toBe(403);
  });

  it("rejects invalid status tabs", async () => {
    const response = await fetch(`${baseUrl}/api/interviews/me?status=invalid`, { headers: candidateHeaders() });
    expect(response.status).toBe(400);
  });

  it("defaults to upcoming, counts both tabs, and omits meeting details", async () => {
    const response = await fetch(`${baseUrl}/api/interviews/me`, { headers: candidateHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { counts: { upcoming: number; completed: number }; items: Array<Record<string, unknown>> };
    expect(body.counts).toEqual({ upcoming: 2, completed: 2 });
    expect(body.items.map((item) => item.id)).toEqual([10, 11]);
    expect(body.items[0]).toMatchObject({
      status: "SCHEDULED",
      startsAt: "2026-06-10T17:00:00.000Z",
      endsAt: "2026-06-10T17:45:00.000Z",
      timezone: "PST",
      local: { date: "2026-06-10", startTime: "09:00", endTime: "09:45" },
      typeLabel: "Technical Video Call",
    });
    for (const item of body.items) {
      expect(item).not.toHaveProperty("meetingUrl");
      expect(item).not.toHaveProperty("location");
    }
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "SCHEDULED", application: { candidateUserId } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    }));
  });

  it("returns completed interviews newest first and retains both counts", async () => {
    const response = await fetch(`${baseUrl}/api/interviews/me?status=completed`, { headers: candidateHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { counts: { upcoming: number; completed: number }; items: Array<{ id: number; status: string }> };
    expect(body.counts).toEqual({ upcoming: 2, completed: 2 });
    expect(body.items.map((item) => item.id)).toEqual([12, 13]);
    expect(body.items.every((item) => item.status === "COMPLETED")).toBe(true);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "COMPLETED", application: { candidateUserId } },
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
    }));
  });

  it("validates detail route ids and hides missing or other-candidate interviews", async () => {
    const invalid = await fetch(`${baseUrl}/api/interviews/me/abc`, { headers: candidateHeaders() });
    expect(invalid.status).toBe(400);
    const missing = await fetch(`${baseUrl}/api/interviews/me/999`, { headers: candidateHeaders() });
    expect(missing.status).toBe(404);
    mocks.findFirst.mockResolvedValueOnce(null);
    const otherCandidate = await fetch(`${baseUrl}/api/interviews/me/10`, { headers: candidateHeaders(otherCandidateId) });
    expect(otherCandidate.status).toBe(404);
  });

  it("returns details with fields appropriate to the interview format", async () => {
    const videoResponse = await fetch(`${baseUrl}/api/interviews/me/10`, { headers: candidateHeaders() });
    expect(videoResponse.status).toBe(200);
    expect(await videoResponse.json()).toMatchObject({
      meetingUrl: "https://meet.example.test/10",
      location: null,
      typeLabel: "Technical Video Call",
    });

    const inPersonResponse = await fetch(`${baseUrl}/api/interviews/me/11`, { headers: candidateHeaders() });
    expect(inPersonResponse.status).toBe(200);
    expect(await inPersonResponse.json()).toMatchObject({
      meetingUrl: null,
      location: "Office 5",
      typeLabel: "In-Person Interview",
    });
  });
});
