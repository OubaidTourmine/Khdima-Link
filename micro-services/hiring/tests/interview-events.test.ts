import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { AppError } from "../src/utils/app-error.js";

const mocks = vi.hoisted(() => ({
  findApplication: vi.fn(),
  createInterview: vi.fn(),
  updateInterview: vi.fn(),
  markCompleted: vi.fn(),
  findInterview: vi.fn(),
  recordDecision: vi.fn(),
  publish: vi.fn(),
  assertAccess: vi.fn(),
  accessibleJobs: vi.fn(),
}));

vi.mock("../src/modules/interviews/interview-repository.js", () => ({
  countCandidateInterviewsByStatus: vi.fn(),
  findCandidateInterviews: vi.fn(),
  findCandidateInterviewById: vi.fn(),
  countRecruiterInterviewsByStatus: vi.fn(),
  findRecruiterInterviews: vi.fn(),
  findApplicationWithInterviewById: mocks.findApplication,
  createInterviewWithTransition: mocks.createInterview,
  findInterviewWithApplicationById: mocks.findInterview,
  updateInterviewSchedule: mocks.updateInterview,
  markInterviewCompleted: mocks.markCompleted,
  recordHiringDecision: mocks.recordDecision,
}));

vi.mock("../src/modules/interviews/recruiter-access.js", () => ({
  assertCanManageApplication: mocks.assertAccess,
  getRecruiterAccessibleJobIds: mocks.accessibleJobs,
}));

vi.mock("../src/events/rabbitmq-publisher.js", () => ({ publishDomainEvent: mocks.publish }));

import app from "../src/app.js";

const recruiterId = "30000000-0000-4000-8000-000000000003";
const candidateId = "10000000-0000-4000-8000-000000000001";

function application(status = "SHORTLISTED", interview: Record<string, unknown> | null = null) {
  return {
    id: 31,
    status,
    candidateUserId: candidateId,
    jobId: 31,
    jobTitle: "Backend Engineer",
    companyName: "Northwind",
    candidateName: "Jordan Lee",
    candidateAvatarUrl: null,
    interview,
  };
}

function scheduledInterview() {
  return {
    id: 41, applicationId: 31, status: "SCHEDULED",
    startsAt: new Date("2099-01-15T17:30:00.000Z"), durationMinutes: 45, timezone: "PST",
    format: "VIDEO", meetingUrl: "https://meet.example.test/41", location: null,
    scheduledBy: recruiterId, completedAt: null, application: application("INTERVIEW"),
  };
}

function completedInterview() {
  return {
    id: 41,
    applicationId: 31,
    status: "COMPLETED",
    startsAt: new Date("2099-01-15T17:30:00.000Z"),
    durationMinutes: 45,
    timezone: "PST",
    format: "VIDEO",
    meetingUrl: "https://meet.example.test/41",
    location: null,
    scheduledBy: recruiterId,
    completedAt: new Date("2099-01-15T18:15:00.000Z"),
    application: application("INTERVIEW"),
  };
}

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  mocks.findApplication.mockResolvedValue(application());
  mocks.createInterview.mockImplementation(async (params: Record<string, unknown>) => ({
    id: 51,
    applicationId: params.applicationId,
    status: "SCHEDULED",
    startsAt: params.startsAt,
    durationMinutes: params.durationMinutes,
    timezone: params.timezone,
    format: params.format,
    meetingUrl: params.meetingUrl,
    location: params.location,
    application: application("INTERVIEW"),
  }));
  mocks.findInterview.mockResolvedValue(completedInterview());
  mocks.updateInterview.mockImplementation(async (_id: number, patch: Record<string, unknown>) => ({
    ...scheduledInterview(), ...patch, application: application("INTERVIEW"),
  }));
  mocks.markCompleted.mockImplementation(async () => ({
    ...scheduledInterview(), status: "COMPLETED", completedAt: new Date(),
  }));
  mocks.recordDecision.mockImplementation(async (params: { decision: string }) => ({
    ...application(params.decision, completedInterview()),
    pendingNotificationId: "55555555-5555-4555-8555-555555555555",
  }));
  mocks.publish.mockResolvedValue(undefined);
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
  vi.restoreAllMocks();
});

function postRequest(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { ...identityHeaders(recruiterId, "RECRUITER"), "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

const videoBody = {
  applicationId: 31,
  date: "2099-01-15",
  time: "09:30",
  timezone: "PST",
  durationMinutes: 45,
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/new",
};

describe("Hiring event publishing", () => {
  it("publishes a contract-compliant InterviewScheduled event after scheduling", async () => {
    const response = await fetch(`${baseUrl}/api/interviews`, postRequest({ ...videoBody, location: "ignored" }));
    expect(response.status).toBe(201);
    expect(mocks.publish).toHaveBeenCalledOnce();
    const [routingKey, event] = mocks.publish.mock.calls[0] as [string, Record<string, unknown>];
    expect(routingKey).toBe("interview.scheduled");
    expect(event).toMatchObject({
      type: "InterviewScheduled",
      version: 1,
      occurredAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
      payload: {
        applicationId: "31",
        interviewId: "51",
        candidateUserId: candidateId,
        jobTitle: "Backend Engineer",
        companyName: "Northwind",
        scheduledAt: "2099-01-15T09:30:00.000-08:00",
        location: "https://meet.example.test/new",
      },
    });
    expect(event.eventId).toEqual(expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i));
  });

  it("publishes the office location for IN_PERSON interviews", async () => {
    const response = await fetch(`${baseUrl}/api/interviews`, postRequest({
      ...videoBody,
      format: "IN_PERSON",
      location: "Office 12",
      meetingUrl: "ignored",
    }));
    expect(response.status).toBe(201);
    expect(mocks.publish.mock.calls[0]?.[1]).toMatchObject({ payload: { location: "Office 12" } });
  });

  it("does not publish when schedule validation or persistence fails", async () => {
    const invalid = await fetch(`${baseUrl}/api/interviews`, postRequest({ ...videoBody, timezone: "XYZ" }));
    expect(invalid.status).toBe(400);
    expect(mocks.publish).not.toHaveBeenCalled();

    mocks.createInterview.mockRejectedValueOnce(new AppError(409, "An interview is already scheduled for this application"));
    const conflict = await fetch(`${baseUrl}/api/interviews`, postRequest(videoBody));
    expect(conflict.status).toBe(409);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("returns a successful schedule if the publisher rejects", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.publish.mockRejectedValueOnce(new Error("broker offline"));
    const response = await fetch(`${baseUrl}/api/interviews`, postRequest(videoBody));
    expect(response.status).toBe(201);
    expect(consoleError).toHaveBeenCalled();
  });


  it("publishes interview.updated only after a schedule or active location changes", async () => {
    mocks.findInterview.mockResolvedValue(scheduledInterview());
    const changedTime = await fetch(`${baseUrl}/api/interviews/41`, {
      ...postRequest({ time: "10:30" }), method: "PATCH",
    });
    expect(changedTime.status).toBe(200);
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(mocks.publish.mock.calls[0]?.[0]).toBe("interview.updated");
    expect(mocks.publish.mock.calls[0]?.[1]).toMatchObject({
      type: "InterviewUpdated", payload: { applicationId: "31", interviewId: "41", candidateUserId: candidateId },
    });

    mocks.publish.mockClear();
    mocks.findInterview.mockResolvedValue(scheduledInterview());
    const changedLocation = await fetch(`${baseUrl}/api/interviews/41`, {
      ...postRequest({ meetingUrl: "https://meet.example.test/updated" }), method: "PATCH",
    });
    expect(changedLocation.status).toBe(200);
    expect(mocks.publish).toHaveBeenCalledOnce();

    mocks.publish.mockClear();
    mocks.findInterview.mockResolvedValue(scheduledInterview());
    const noOp = await fetch(`${baseUrl}/api/interviews/41`, {
      ...postRequest({ time: "09:30" }), method: "PATCH",
    });
    expect(noOp.status).toBe(200);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("does not publish an update event for an interview status change", async () => {
    mocks.findInterview.mockResolvedValue(scheduledInterview());
    const response = await fetch(`${baseUrl}/api/interviews/41/complete`, postRequest({}));
    expect(response.status).toBe(200);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("gives each real interview update a fresh eventId", async () => {
    mocks.findInterview.mockResolvedValue(scheduledInterview());
    for (const time of ["10:30", "11:30"]) {
      const response = await fetch(`${baseUrl}/api/interviews/41`, {
        ...postRequest({ time }), method: "PATCH",
      });
      expect(response.status).toBe(200);
    }
    const first = (mocks.publish.mock.calls[0]?.[1] as Record<string, unknown>).eventId;
    const second = (mocks.publish.mock.calls[1]?.[1] as Record<string, unknown>).eventId;
    expect(mocks.publish).toHaveBeenCalledTimes(2);
    expect(first).not.toBe(second);
  });

  it.each([
    ["ACCEPTED", "application.accepted", "ApplicationAccepted"],
    ["REJECTED", "application.rejected", "ApplicationRejected"],
  ] as const)("publishes %s decision with the matching event contract", async (decision, routingKey, type) => {
    const response = await fetch(`${baseUrl}/api/interviews/41/decision`, postRequest({ decision }));
    expect(response.status).toBe(200);
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(mocks.publish).toHaveBeenCalledWith(routingKey, expect.objectContaining({
      type,
      version: 1,
      payload: {
        applicationId: "31",
        candidateUserId: candidateId,
        jobTitle: "Backend Engineer",
        companyName: "Northwind",
      },
    }));
  });

  it("does not publish when the decision state guard rejects", async () => {
    mocks.findInterview.mockResolvedValueOnce({
      ...completedInterview(),
      status: "SCHEDULED",
    });
    const response = await fetch(`${baseUrl}/api/interviews/41/decision`, postRequest({ decision: "ACCEPTED" }));
    expect(response.status).toBe(409);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("returns a successful decision if the publisher rejects", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.publish.mockRejectedValueOnce(new Error("broker offline"));
    const response = await fetch(`${baseUrl}/api/interviews/41/decision`, postRequest({ decision: "ACCEPTED" }));
    expect(response.status).toBe(200);
    expect(consoleError).toHaveBeenCalled();
  });
});
