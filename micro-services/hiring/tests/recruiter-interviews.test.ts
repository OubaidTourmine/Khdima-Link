import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { AppError } from "../src/utils/app-error.js";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  find: vi.fn(),
  findApplication: vi.fn(),
  findInterview: vi.fn(),
  assertAccess: vi.fn(),
  accessibleJobs: vi.fn(),
}));

vi.mock("../src/modules/interviews/interview-repository.js", () => ({
  countRecruiterInterviewsByStatus: mocks.count,
  findRecruiterInterviews: mocks.find,
  findApplicationWithInterviewById: mocks.findApplication,
  findInterviewWithApplicationById: mocks.findInterview,
}));

vi.mock("../src/modules/interviews/recruiter-access.js", () => ({
  assertCanManageApplication: mocks.assertAccess,
  getRecruiterAccessibleJobIds: mocks.accessibleJobs,
}));

import app from "../src/app.js";

const recruiterId = "30000000-0000-4000-8000-000000000003";
const candidateId = "10000000-0000-4000-8000-000000000001";
const scheduledInterview = {
  id: 21,
  applicationId: 221,
  status: "SCHEDULED",
  startsAt: new Date("2026-08-10T16:00:00.000Z"),
  durationMinutes: 45,
  timezone: "PST",
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/21",
  location: "stale location",
  application: { jobTitle: "Backend Engineer", companyName: "Northwind", candidateName: "  Jordan Lee  " },
};
const completedInterview = {
  ...scheduledInterview,
  id: 22,
  applicationId: 222,
  status: "COMPLETED",
  startsAt: new Date("2026-07-10T16:00:00.000Z"),
  application: { jobTitle: "Platform Engineer", companyName: "Contoso", candidateName: null },
};
const scheduledLaterInterview = {
  ...scheduledInterview,
  id: 23,
  applicationId: 223,
  startsAt: new Date("2026-08-12T16:00:00.000Z"),
  application: { jobTitle: "Data Engineer", companyName: "Adventure Works", candidateName: "Morgan" },
};
const completedEarlierInterview = {
  ...completedInterview,
  id: 24,
  applicationId: 224,
  startsAt: new Date("2026-06-10T16:00:00.000Z"),
  application: { jobTitle: "QA Engineer", companyName: "Fabrikam", candidateName: "Sam" },
};

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  mocks.count.mockResolvedValue({ upcoming: 2, completed: 2 });
  mocks.find.mockImplementation(async (status: string) => status === "SCHEDULED"
    ? [scheduledInterview, scheduledLaterInterview]
    : [completedInterview, completedEarlierInterview]);
  mocks.findApplication.mockResolvedValue(null);
  mocks.findInterview.mockResolvedValue(null);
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

function recruiterHeaders(userId = recruiterId, role = "RECRUITER"): HeadersInit {
  return identityHeaders(userId, role);
}

function application(status: string, interview: typeof scheduledInterview | null) {
  return {
    id: 31,
    status,
    candidateName: null,
    candidateAvatarUrl: null,
    jobTitle: "Backend Engineer",
    companyName: "Northwind",
    jobId: 31,
    candidateUserId: candidateId,
    cvId: 4,
    applicationNote: null,
    employmentType: null,
    location: null,
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    updatedAt: new Date("2026-06-01T00:00:00.000Z"),
    interview,
  };
}

describe("recruiter interview endpoints", () => {
  it("requires recruiter identity and role", async () => {
    const missing = await fetch(`${baseUrl}/api/interviews`, { headers: { "x-user-role": "RECRUITER" } });
    expect(missing.status).toBe(401);
    const malformed = await fetch(`${baseUrl}/api/interviews`, { headers: recruiterHeaders("bad-id") });
    expect(malformed.status).toBe(401);
    const candidate = await fetch(`${baseUrl}/api/interviews`, { headers: recruiterHeaders(recruiterId, "CANDIDATE") });
    expect(candidate.status).toBe(403);
  });

  it("validates status tabs", async () => {
    const response = await fetch(`${baseUrl}/api/interviews?status=invalid`, { headers: recruiterHeaders() });
    expect(response.status).toBe(400);
  });

  it("defaults to upcoming and maps snapshots, local schedule, and candidate fallback", async () => {
    const response = await fetch(`${baseUrl}/api/interviews`, { headers: recruiterHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { counts: { upcoming: number; completed: number }; items: Array<Record<string, unknown>> };
    expect(body.counts).toEqual({ upcoming: 2, completed: 2 });
    expect(body.items.map((item) => item.id)).toEqual([21, 23]);
    expect(body.items[0]).toMatchObject({
      candidateName: "Jordan Lee",
      status: "SCHEDULED",
      startsAt: "2026-08-10T16:00:00.000Z",
      endsAt: "2026-08-10T16:45:00.000Z",
      local: { date: "2026-08-10", startTime: "08:00", endTime: "08:45" },
    });
    expect(mocks.find).toHaveBeenCalledWith("SCHEDULED", [31], recruiterId);
    expect(mocks.accessibleJobs).toHaveBeenCalledWith(recruiterId);
  });

  it("returns completed items newest first", async () => {
    const response = await fetch(`${baseUrl}/api/interviews?status=completed`, { headers: recruiterHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { counts: { upcoming: number; completed: number }; items: Array<Record<string, unknown>> };
    expect(body.counts).toEqual({ upcoming: 2, completed: 2 });
    expect(body.items.map((item) => item.id)).toEqual([22, 24]);
    expect(body.items[0]).toMatchObject({ candidateName: "Candidate", status: "COMPLETED" });
    expect(mocks.find).toHaveBeenCalledWith("COMPLETED", [31], recruiterId);
  });

  it("returns no interviews without queries when recruiter has no accessible jobs", async () => {
    mocks.accessibleJobs.mockResolvedValueOnce([]);
    const response = await fetch(`${baseUrl}/api/interviews`, { headers: recruiterHeaders() });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ counts: { upcoming: 0, completed: 0 }, items: [] });
    expect(mocks.count).not.toHaveBeenCalled();
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("validates application ids and returns 404 for missing applications", async () => {
    const invalid = await fetch(`${baseUrl}/api/interviews/application/abc`, { headers: recruiterHeaders() });
    expect(invalid.status).toBe(400);
    const missing = await fetch(`${baseUrl}/api/interviews/application/31`, { headers: recruiterHeaders() });
    expect(missing.status).toBe(404);
  });

  it("conceals applications denied by recruiter access", async () => {
    mocks.findApplication.mockResolvedValueOnce(application("INTERVIEW", scheduledInterview));
    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Application not found"));
    const response = await fetch(`${baseUrl}/api/interviews/application/31`, { headers: recruiterHeaders() });
    expect(response.status).toBe(404);
    expect(mocks.assertAccess).toHaveBeenCalledWith(recruiterId, { id: 31, jobId: 31 });
  });

  it.each([
    ["UNDER_REVIEW", null, "NOT_SCHEDULED"],
    ["INTERVIEW", "SCHEDULED", "SCHEDULED"],
    ["INTERVIEW", "COMPLETED", "COMPLETED_PENDING_DECISION"],
    ["ACCEPTED", null, "ACCEPTED"],
    ["REJECTED", null, "REJECTED"],
  ] as const)("derives recruiter page state %s / %s", async (applicationStatus, interviewStatus, expectedState) => {
    const interview = interviewStatus ? { ...scheduledInterview, status: interviewStatus } : null;
    mocks.findApplication.mockResolvedValueOnce(application(applicationStatus, interview));
    const response = await fetch(`${baseUrl}/api/interviews/application/31`, { headers: recruiterHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { state: string; interview: Record<string, unknown> | null; application: Record<string, unknown> };
    expect(body.state).toBe(expectedState);
    if (!interviewStatus) {
      expect(body.interview).toBeNull();
    } else {
      expect(body.interview).toMatchObject({
        local: { date: "2026-08-10", startTime: "08:00", endTime: "08:45" },
        meetingUrl: "https://meet.example.test/21",
        location: null,
      });
    }
    expect(body.application.candidateName).toBe("Candidate");
  });

  it("loads recruiter interview details by interview id and checks application access", async () => {
    const invalid = await fetch(`${baseUrl}/api/interviews/abc`, { headers: recruiterHeaders() });
    expect(invalid.status).toBe(400);

    const missing = await fetch(`${baseUrl}/api/interviews/21`, { headers: recruiterHeaders() });
    expect(missing.status).toBe(404);

    const appRecord = application("INTERVIEW", scheduledInterview);
    mocks.findInterview.mockResolvedValueOnce({ ...scheduledInterview, application: appRecord });
    const response = await fetch(`${baseUrl}/api/interviews/21`, { headers: recruiterHeaders() });
    expect(response.status).toBe(200);
    const body = await response.json() as { state: string; interview: Record<string, unknown> | null; application: Record<string, unknown> };
    expect(body.state).toBe("SCHEDULED");
    expect(body.application).toMatchObject({ id: 31, jobId: 31, jobTitle: "Backend Engineer" });
    expect(body.interview).toMatchObject({ id: 21, meetingUrl: "https://meet.example.test/21" });
    expect(mocks.assertAccess).toHaveBeenCalledWith(recruiterId, { id: 31, jobId: 31 });
  });
});
