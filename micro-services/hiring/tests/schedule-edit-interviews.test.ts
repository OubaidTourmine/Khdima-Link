import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { AppError } from "../src/utils/app-error.js";

const mocks = vi.hoisted(() => ({
  prisma: {
    interview: {
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    application: { findUnique: vi.fn(), update: vi.fn() },
    applicationStatusHistory: { create: vi.fn() },
    $transaction: vi.fn(),
  },
  assertAccess: vi.fn(),
  accessibleJobs: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({ prisma: mocks.prisma }));
vi.mock("../src/modules/interviews/recruiter-access.js", () => ({
  assertCanManageApplication: mocks.assertAccess,
  getRecruiterAccessibleJobIds: mocks.accessibleJobs,
}));

import app from "../src/app.js";

const recruiterId = "30000000-0000-4000-8000-000000000003";
const candidateId = "10000000-0000-4000-8000-000000000001";
const applicationRecord = (status = "SHORTLISTED", interview: unknown = null) => ({
  id: 31,
  status,
  candidateUserId: candidateId,
  jobId: 31,
  cvId: 4,
  applicationNote: null,
  jobTitle: "Backend Engineer",
  companyName: "Northwind",
  employmentType: null,
  location: null,
  candidateName: "Jordan Lee",
  candidateAvatarUrl: "https://images.example.test/jordan.png",
  createdAt: new Date("2098-12-01T00:00:00.000Z"),
  updatedAt: new Date("2098-12-01T00:00:00.000Z"),
  interview,
});

const existingInterview = (status = "SCHEDULED") => ({
  id: 41,
  applicationId: 31,
  status,
  startsAt: new Date("2099-01-15T17:30:00.000Z"),
  durationMinutes: 45,
  timezone: "PST",
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/original",
  location: null,
  scheduledBy: recruiterId,
  completedAt: status === "COMPLETED" ? new Date("2099-01-15T18:15:00.000Z") : null,
  createdAt: new Date("2098-12-01T00:00:00.000Z"),
  updatedAt: new Date("2098-12-01T00:00:00.000Z"),
});

let server: Server;
let baseUrl: string;
let latestCreatedInterview: Record<string, unknown> | null;

beforeEach(async () => {
  latestCreatedInterview = null;
  mocks.prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
    interview: {
      create: mocks.prisma.interview.create,
      findUniqueOrThrow: mocks.prisma.interview.findUniqueOrThrow,
    },
    application: { update: mocks.prisma.application.update },
    applicationStatusHistory: { create: mocks.prisma.applicationStatusHistory.create },
  }));
  mocks.prisma.application.findUnique.mockResolvedValue(applicationRecord());
  mocks.prisma.application.update.mockResolvedValue({ ...applicationRecord(), status: "INTERVIEW" });
  mocks.prisma.applicationStatusHistory.create.mockResolvedValue({});
  mocks.prisma.interview.create.mockImplementation(async (args: { data: Record<string, unknown> }) => {
    const record = {
      id: 51,
      ...args.data,
      application: { ...applicationRecord(), status: "INTERVIEW" },
    };
    latestCreatedInterview = record;
    return record;
  });
  mocks.prisma.interview.findUniqueOrThrow.mockImplementation(async () => latestCreatedInterview);
  mocks.prisma.interview.findUnique.mockImplementation(async (args: { where: { id: number } }) =>
    args.where.id === 41 ? { ...existingInterview(), application: applicationRecord("INTERVIEW") } : null,
  );
  mocks.prisma.interview.update.mockImplementation(async (args: { where: { id: number }; data: Record<string, unknown> }) => ({
    ...existingInterview(),
    ...args.data,
    application: applicationRecord("INTERVIEW"),
  }));
  mocks.assertAccess.mockResolvedValue(undefined);
  mocks.accessibleJobs.mockResolvedValue([31]);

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

function headers(role = "RECRUITER", userId = recruiterId): HeadersInit {
  return identityHeaders(userId, role);
}

function jsonRequest(method: string, body?: unknown, role = "RECRUITER"): RequestInit {
  return {
    method,
    headers: { ...headers(role), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

const validVideoBody = {
  applicationId: 31,
  date: "2099-01-15",
  time: "09:30",
  timezone: "PST",
  durationMinutes: 45,
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/new",
};

describe("schedule and edit interview endpoints", () => {
  it("enforces recruiter authentication", async () => {
    const unauthorized = await fetch(`${baseUrl}/api/interviews`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(validVideoBody),
    });
    expect(unauthorized.status).toBe(401);
    const forbidden = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody, "CANDIDATE"));
    expect(forbidden.status).toBe(403);
  });

  it("returns 404 for a missing application or denied access", async () => {
    mocks.prisma.application.findUnique.mockResolvedValueOnce(null);
    const missing = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
    expect(missing.status).toBe(404);

    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Application not found"));
    const denied = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
    expect(denied.status).toBe(404);
  });

  it.each([
    [{ ...validVideoBody, date: "2000-01-01", time: "10:00" }],
    [{ ...validVideoBody, timezone: "XYZ" }],
    [{ ...validVideoBody, durationMinutes: 35 }],
    [{ ...validVideoBody, meetingUrl: "javascript:alert(1)" }],
    [{ ...validVideoBody, format: "IN_PERSON", meetingUrl: undefined, location: " " }],
  ])("rejects invalid schedule input", async (body) => {
    const response = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", body));
    expect(response.status).toBe(400);
    expect(mocks.prisma.interview.create).not.toHaveBeenCalled();
  });

  it("rejects applications with an interview or a terminal application status", async () => {
    mocks.prisma.application.findUnique.mockResolvedValueOnce(applicationRecord("INTERVIEW", existingInterview()));
    const alreadyScheduled = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
    expect(alreadyScheduled.status).toBe(409);

    for (const status of ["UNDER_REVIEW", "SUBMITTED", "ACCEPTED", "REJECTED"]) {
      mocks.prisma.application.findUnique.mockResolvedValueOnce(applicationRecord(status));
      const response = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
      expect(response.status).toBe(409);
    }
    expect(mocks.prisma.interview.create).not.toHaveBeenCalled();
  });

  it("maps a Prisma P2002 create race to HTTP 409", async () => {
    mocks.prisma.interview.create.mockRejectedValueOnce({ code: "P2002" });
    const response = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("An interview is already scheduled for this application");
  });

  it.each(["SHORTLISTED"] as const)("schedules and transitions %s applications atomically", async (status) => {
    mocks.prisma.application.findUnique.mockResolvedValueOnce(applicationRecord(status));
    const response = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", { ...validVideoBody, location: "ignored" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      status: "SCHEDULED",
      applicationId: 31,
      startsAt: "2099-01-15T17:30:00.000Z",
      endsAt: "2099-01-15T18:15:00.000Z",
      timezone: "PST",
      local: { date: "2099-01-15", startTime: "09:30", endTime: "10:15" },
      meetingUrl: "https://meet.example.test/new",
      location: null,
    });
    expect(mocks.prisma.$transaction).toHaveBeenCalledOnce();
    expect(mocks.prisma.interview.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ applicationId: 31, scheduledBy: recruiterId, location: null }),
    }));
    expect(mocks.prisma.application.update).toHaveBeenCalledWith({ where: { id: 31, status, recruiterUserId: recruiterId }, data: { status: "INTERVIEW" } });
    expect(mocks.prisma.applicationStatusHistory.create).toHaveBeenCalledWith({
      data: { applicationId: 31, fromStatus: status, toStatus: "INTERVIEW", changedBy: recruiterId, note: "Interview scheduled" },
    });
  });

  it("does not add a redundant status-history row when already in INTERVIEW", async () => {
    mocks.prisma.application.findUnique.mockResolvedValueOnce(applicationRecord("INTERVIEW"));
    const response = await fetch(`${baseUrl}/api/interviews`, jsonRequest("POST", validVideoBody));
    expect(response.status).toBe(201);
    expect(mocks.prisma.application.update).not.toHaveBeenCalled();
    expect(mocks.prisma.applicationStatusHistory.create).not.toHaveBeenCalled();
  });

  it("rejects empty and past interview edits", async () => {
    const empty = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", {}));
    expect(empty.status).toBe(400);
    const past = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { date: "2000-01-01" }));
    expect(past.status).toBe(400);
    expect(mocks.prisma.interview.update).not.toHaveBeenCalled();
  });

  it("returns 404 for missing interview and recruiter access denial", async () => {
    mocks.prisma.interview.findUnique.mockResolvedValueOnce(null);
    const missing = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { time: "10:00" }));
    expect(missing.status).toBe(404);

    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Interview not found"));
    const denied = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { time: "10:00" }));
    expect(denied.status).toBe(404);
  });

  it("rejects edits to completed interviews", async () => {
    mocks.prisma.interview.findUnique.mockResolvedValueOnce({
      ...existingInterview("COMPLETED"),
      application: applicationRecord("INTERVIEW"),
    });
    const response = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { time: "10:00" }));
    expect(response.status).toBe(409);
    expect(mocks.prisma.interview.update).not.toHaveBeenCalled();
  });

  it("preserves unchanged schedule fields during partial updates", async () => {
    const response = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { time: "11:15", durationMinutes: 60 }));
    expect(response.status).toBe(200);
    expect(mocks.prisma.interview.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 41 },
      data: {
        startsAt: new Date("2099-01-15T19:15:00.000Z"),
        durationMinutes: 60,
        timezone: "PST",
        format: "VIDEO",
        meetingUrl: "https://meet.example.test/original",
        location: null,
      },
    }));
  });

  it("switches formats by clearing stale fields and requires the new format field", async () => {
    const response = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { format: "IN_PERSON", location: "Office 12" }));
    expect(response.status).toBe(200);
    expect(mocks.prisma.interview.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ format: "IN_PERSON", meetingUrl: null, location: "Office 12" }),
    }));

    mocks.prisma.interview.update.mockClear();
    const missingLocation = await fetch(`${baseUrl}/api/interviews/41`, jsonRequest("PATCH", { format: "IN_PERSON" }));
    expect(missingLocation.status).toBe(400);
    expect(mocks.prisma.interview.update).not.toHaveBeenCalled();
  });
});
