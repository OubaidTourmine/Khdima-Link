import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { AppError } from "../src/utils/app-error.js";

const mocks = vi.hoisted(() => ({
  prisma: {
    interview: { findUnique: vi.fn(), update: vi.fn() },
    application: { update: vi.fn(), findUniqueOrThrow: vi.fn() },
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

interface MockApplication {
  id: number;
  status: string;
  candidateUserId: string;
  jobId: number;
  jobTitle: string;
  companyName: string;
  candidateName: string | null;
  candidateAvatarUrl: string | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  interview: MockInterview | null;
}

interface MockInterview {
  id: number;
  applicationId: number;
  status: "SCHEDULED" | "COMPLETED";
  startsAt: Date;
  durationMinutes: number;
  timezone: string;
  format: "VIDEO" | "IN_PERSON";
  meetingUrl: string | null;
  location: string | null;
  scheduledBy: string;
  completedAt: Date | null;
  application: MockApplication;
}

function makeApplication(status = "INTERVIEW"): MockApplication {
  return {
    id: 31,
    status,
    candidateUserId: candidateId,
    jobId: 31,
    jobTitle: "Backend Engineer",
    companyName: "Northwind",
    candidateName: "Jordan Lee",
    candidateAvatarUrl: "https://images.example.test/jordan.png",
    decidedAt: null,
    decidedBy: null,
    interview: null,
  };
}

function makeInterview(status: "SCHEDULED" | "COMPLETED" = "SCHEDULED", application = makeApplication()): MockInterview {
  const interview: MockInterview = {
    id: 41,
    applicationId: application.id,
    status,
    startsAt: new Date("2099-01-15T17:30:00.000Z"),
    durationMinutes: 45,
    timezone: "PST",
    format: "VIDEO",
    meetingUrl: "https://meet.example.test/41",
    location: null,
    scheduledBy: recruiterId,
    completedAt: status === "COMPLETED" ? new Date("2099-01-15T18:15:00.000Z") : null,
    application,
  };
  application.interview = interview;
  return interview;
}

let currentApplication: MockApplication;
let currentInterview: MockInterview | null;
let server: Server;
let baseUrl: string;

beforeEach(async () => {
  currentApplication = makeApplication();
  currentInterview = makeInterview("SCHEDULED", currentApplication);

  mocks.prisma.interview.findUnique.mockImplementation(async (args: { where: { id: number } }) =>
    currentInterview?.id === args.where.id ? currentInterview : null,
  );
  mocks.prisma.interview.update.mockImplementation(async (args: { where: { id: number }; data: Partial<MockInterview> }) => {
    if (!currentInterview || currentInterview.id !== args.where.id) throw new Error("Interview not found");
    currentInterview = { ...currentInterview, ...args.data, application: currentApplication };
    currentApplication.interview = currentInterview;
    return currentInterview;
  });
  mocks.prisma.application.update.mockImplementation(async (args: { where: { id: number }; data: Partial<MockApplication> }) => {
    if (currentApplication.id !== args.where.id) throw new Error("Application not found");
    Object.assign(currentApplication, args.data);
    return currentApplication;
  });
  mocks.prisma.application.findUniqueOrThrow.mockImplementation(async (args: { where: { id: number } }) => {
    if (currentApplication.id !== args.where.id) throw new Error("Application not found");
    return currentApplication;
  });
  mocks.prisma.applicationStatusHistory.create.mockResolvedValue({});
  mocks.prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
    application: {
      update: mocks.prisma.application.update,
      findUniqueOrThrow: mocks.prisma.application.findUniqueOrThrow,
    },
    applicationStatusHistory: { create: mocks.prisma.applicationStatusHistory.create },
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

function headers(role = "RECRUITER"): HeadersInit {
  return identityHeaders(recruiterId, role);
}

function postRequest(body?: unknown, role = "RECRUITER"): RequestInit {
  return {
    method: "POST",
    headers: { ...headers(role), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

describe("complete interview endpoint", () => {
  const endpoint = "/api/interviews/41/complete";

  it("enforces auth and validates the route id", async () => {
    const missing = await fetch(`${baseUrl}${endpoint}`, { method: "POST" });
    expect(missing.status).toBe(401);
    const candidate = await fetch(`${baseUrl}${endpoint}`, postRequest(undefined, "CANDIDATE"));
    expect(candidate.status).toBe(403);
    const invalid = await fetch(`${baseUrl}/api/interviews/abc/complete`, postRequest());
    expect(invalid.status).toBe(400);
  });

  it("returns 404 for a missing interview or recruiter denial", async () => {
    currentInterview = null;
    const missing = await fetch(`${baseUrl}${endpoint}`, postRequest());
    expect(missing.status).toBe(404);

    currentInterview = makeInterview("SCHEDULED", currentApplication);
    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Interview not found"));
    const denied = await fetch(`${baseUrl}${endpoint}`, postRequest());
    expect(denied.status).toBe(404);
  });

  it("rejects already completed interviews without updating them", async () => {
    currentInterview = makeInterview("COMPLETED", currentApplication);
    const response = await fetch(`${baseUrl}${endpoint}`, postRequest());
    expect(response.status).toBe(409);
    expect(mocks.prisma.interview.update).not.toHaveBeenCalled();
  });

  it("marks a scheduled interview complete and returns its completed detail", async () => {
    const response = await fetch(`${baseUrl}${endpoint}`, postRequest());
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, unknown>;
    expect(body).toMatchObject({ status: "COMPLETED", applicationId: 31, typeLabel: "Technical Video Call" });
    expect(currentInterview?.status).toBe("COMPLETED");
    expect(currentInterview?.completedAt).toBeInstanceOf(Date);
    expect(mocks.prisma.interview.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 41 },
      data: expect.objectContaining({ status: "COMPLETED", completedAt: expect.any(Date) }),
    }));
  });
});

describe("hiring decision endpoint", () => {
  const endpoint = "/api/interviews/41/decision";

  it("enforces auth and validates decision input", async () => {
    const missing = await fetch(`${baseUrl}${endpoint}`, { method: "POST" });
    expect(missing.status).toBe(401);
    const candidate = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "ACCEPTED" }, "CANDIDATE"));
    expect(candidate.status).toBe(403);
    const invalidValue = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "MAYBE" }));
    expect(invalidValue.status).toBe(400);
    const empty = await fetch(`${baseUrl}${endpoint}`, postRequest({}));
    expect(empty.status).toBe(400);
  });

  it("returns 404 for a missing interview or recruiter denial", async () => {
    currentInterview = null;
    const missing = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "ACCEPTED" }));
    expect(missing.status).toBe(404);

    currentInterview = makeInterview("COMPLETED", currentApplication);
    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Interview not found"));
    const denied = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "ACCEPTED" }));
    expect(denied.status).toBe(404);
  });

  it("requires completion and rejects applications with an existing decision", async () => {
    const scheduled = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "ACCEPTED" }));
    expect(scheduled.status).toBe(409);
    expect((await scheduled.json()).error).toBe("Interview must be completed before recording a hiring decision");
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();

    currentInterview = makeInterview("COMPLETED", currentApplication);
    currentApplication.status = "ACCEPTED";
    const accepted = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision: "REJECTED" }));
    expect(accepted.status).toBe(409);
    expect((await accepted.json()).error).toBe("A hiring decision has already been recorded for this application");
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["ACCEPTED", "Candidate accepted"],
    ["REJECTED", "Candidate rejected"],
  ] as const)("records the %s decision and status-history entry", async (decision, note) => {
    currentInterview = makeInterview("COMPLETED", currentApplication);
    const response = await fetch(`${baseUrl}${endpoint}`, postRequest({ decision }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      state: decision,
      application: { id: 31, status: decision, candidateName: "Jordan Lee" },
      interview: { status: "COMPLETED" },
    });
    expect(mocks.prisma.$transaction).toHaveBeenCalledOnce();
    expect(mocks.prisma.application.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 31, status: "INTERVIEW", recruiterUserId: recruiterId },
      data: expect.objectContaining({ status: decision, decidedBy: recruiterId, decidedAt: expect.any(Date) }),
    }));
    expect(mocks.prisma.applicationStatusHistory.create).toHaveBeenCalledWith({
      data: { applicationId: 31, fromStatus: "INTERVIEW", toStatus: decision, changedBy: recruiterId, note, pendingNotificationId: expect.any(String) },
    });
  });
});
