import { identityHeaders } from "./identity-headers.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { AppError } from "../src/utils/app-error.js";

const mocks = vi.hoisted(() => ({
  countCandidate: vi.fn(),
  listCandidate: vi.fn(),
  findCandidate: vi.fn(),
  countRecruiter: vi.fn(),
  listRecruiter: vi.fn(),
  findApplication: vi.fn(),
  createInterview: vi.fn(),
  findInterview: vi.fn(),
  updateInterview: vi.fn(),
  completeInterview: vi.fn(),
  recordDecision: vi.fn(),
  assertAccess: vi.fn(),
  accessibleJobs: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("../src/modules/interviews/interview-repository.js", () => ({
  countCandidateInterviewsByStatus: mocks.countCandidate,
  findCandidateInterviews: mocks.listCandidate,
  findCandidateInterviewById: mocks.findCandidate,
  countRecruiterInterviewsByStatus: mocks.countRecruiter,
  findRecruiterInterviews: mocks.listRecruiter,
  findApplicationWithInterviewById: mocks.findApplication,
  createInterviewWithTransition: mocks.createInterview,
  findInterviewWithApplicationById: mocks.findInterview,
  updateInterviewSchedule: mocks.updateInterview,
  markInterviewCompleted: mocks.completeInterview,
  recordHiringDecision: mocks.recordDecision,
}));

vi.mock("../src/modules/interviews/recruiter-access.js", () => ({
  assertCanManageApplication: mocks.assertAccess,
  getRecruiterAccessibleJobIds: mocks.accessibleJobs,
}));

vi.mock("../src/events/rabbitmq-publisher.js", () => ({ publishDomainEvent: mocks.publish }));

import app from "../src/app.js";

const candidateA = "10000000-0000-4000-8000-000000000001";
const candidateB = "20000000-0000-4000-8000-000000000002";
const recruiterA = "30000000-0000-4000-8000-000000000003";
const recruiterB = "40000000-0000-4000-8000-000000000004";

function application(status = "SHORTLISTED", interview: Record<string, unknown> | null = null) {
  return {
    id: 1,
    status,
    candidateUserId: candidateA,
    jobId: 1,
    jobTitle: "Backend Engineer",
    companyName: "Northwind",
    candidateName: "Jordan Lee",
    candidateAvatarUrl: null,
    interview,
  };
}

function interview(status = "SCHEDULED", app = application("INTERVIEW")) {
  return {
    id: 1,
    applicationId: app.id,
    status,
    startsAt: new Date("2099-06-10T17:00:00.000Z"),
    durationMinutes: 45,
    timezone: "PST",
    format: "VIDEO",
    meetingUrl: "https://meet.example.test/one",
    location: null,
    scheduledBy: recruiterA,
    completedAt: status === "COMPLETED" ? new Date("2099-06-10T17:45:00.000Z") : null,
    application: app,
  };
}

const scheduleBody = {
  applicationId: 1,
  date: "2099-06-10",
  time: "10:00",
  timezone: "PST",
  durationMinutes: 45,
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/new",
};

interface RouteCase {
  label: string;
  method: "GET" | "POST" | "PATCH";
  path: string;
  role: "CANDIDATE" | "RECRUITER";
  body?: unknown;
}

const routes: RouteCase[] = [
  { label: "candidate list", method: "GET", path: "/api/interviews/me", role: "CANDIDATE" },
  { label: "candidate detail", method: "GET", path: "/api/interviews/me/1", role: "CANDIDATE" },
  { label: "recruiter list", method: "GET", path: "/api/interviews", role: "RECRUITER" },
  { label: "recruiter application detail", method: "GET", path: "/api/interviews/application/1", role: "RECRUITER" },
  { label: "schedule", method: "POST", path: "/api/interviews", role: "RECRUITER", body: scheduleBody },
  { label: "edit", method: "PATCH", path: "/api/interviews/1", role: "RECRUITER", body: { time: "11:00" } },
  { label: "complete", method: "POST", path: "/api/interviews/1/complete", role: "RECRUITER" },
  { label: "decision", method: "POST", path: "/api/interviews/1/decision", role: "RECRUITER", body: { decision: "ACCEPTED" } },
];

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  const candidateInterview = interview("SCHEDULED", application("INTERVIEW"));
  const recruiterApplication = application("SHORTLISTED");
  mocks.countCandidate.mockResolvedValue({ upcoming: 1, completed: 0 });
  mocks.listCandidate.mockResolvedValue([candidateInterview]);
  mocks.findCandidate.mockImplementation(async (_id: number, candidateId: string) =>
    candidateId === candidateA ? candidateInterview : null,
  );
  mocks.countRecruiter.mockResolvedValue({ upcoming: 1, completed: 0 });
  mocks.listRecruiter.mockResolvedValue([candidateInterview]);
  mocks.findApplication.mockResolvedValue(recruiterApplication);
  mocks.createInterview.mockImplementation(async (params: Record<string, unknown>) => ({
    ...interview("SCHEDULED", application("INTERVIEW")),
    ...params,
    id: 2,
    applicationId: 1,
    application: application("INTERVIEW"),
  }));
  mocks.findInterview.mockImplementation(async (_id: number) => candidateInterview);
  mocks.updateInterview.mockImplementation(async (_id: number, params: Record<string, unknown>) => ({
    ...candidateInterview,
    ...params,
    application: candidateInterview.application,
  }));
  mocks.completeInterview.mockImplementation(async () => interview("COMPLETED", application("INTERVIEW")));
  mocks.recordDecision.mockImplementation(async (params: { decision: string }) =>
    application(params.decision, interview("COMPLETED", application("INTERVIEW"))),
  );
  mocks.assertAccess.mockResolvedValue(undefined);
  mocks.accessibleJobs.mockResolvedValue([31]);
  mocks.publish.mockResolvedValue(undefined);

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

function request(route: RouteCase, userId?: string, role?: string): RequestInit {
  const headers: Record<string, string> = {};
  if (userId !== undefined) Object.assign(headers, identityHeaders(userId, role));
  if (route.body !== undefined) headers["content-type"] = "application/json";
  return {
    method: route.method,
    headers,
    ...(route.body === undefined ? {} : { body: JSON.stringify(route.body) }),
  };
}

async function call(route: RouteCase, userId?: string, role?: string): Promise<Response> {
  return fetch(`${baseUrl}${route.path}`, request(route, userId, role));
}

describe("interview endpoint identity and role matrix", () => {
  it.each(routes)("requires JWT subject on $label", async (route) => {
    expect((await call(route, undefined, route.role)).status).toBe(401);
  });

  it.each(routes)("rejects non-UUID JWT subject on $label", async (route) => {
    expect((await call(route, "not-a-uuid", route.role)).status).toBe(401);
  });

  it.each(routes)("rejects missing JWT role on $label", async (route) => {
    expect((await call(route, route.role === "CANDIDATE" ? candidateA : recruiterA)).status).toBe(401);
  });

  it.each(routes)("rejects unknown JWT role on $label", async (route) => {
    expect((await call(route, route.role === "CANDIDATE" ? candidateA : recruiterA, "ADMIN")).status).toBe(403);
  });

  it.each(routes)("rejects an empty JWT role on $label", async (route) => {
    expect((await call(route, route.role === "CANDIDATE" ? candidateA : recruiterA, "")).status).toBe(403);
  });

  it.each(routes.filter((route) => route.role === "CANDIDATE"))(
    "does not let a recruiter call $label",
    async (route) => expect((await call(route, recruiterA, "RECRUITER")).status).toBe(403),
  );

  it.each(routes.filter((route) => route.role === "RECRUITER"))(
    "does not let a candidate call $label",
    async (route) => expect((await call(route, candidateA, "CANDIDATE")).status).toBe(403),
  );
});

describe("interview endpoint ownership isolation", () => {
  it("returns 404 when Candidate B requests Candidate A's interview", async () => {
    const response = await call(routes[1]!, candidateB, "CANDIDATE");
    expect(response.status).toBe(404);
  });

  it.each([
    routes[3]!,
    routes[4]!,
    routes[5]!,
    routes[6]!,
    routes[7]!,
  ])("returns 404 when a different recruiter is denied access to $label", async (route) => {
    mocks.assertAccess.mockRejectedValueOnce(new AppError(404, "Application not found"));
    const response = await call(route, recruiterB, "RECRUITER");
    expect(response.status).toBe(404);
  });
});

describe("interview route precedence and input hardening", () => {
  it("keeps /me and /application/1 on their intended handlers", async () => {
    const candidateResponse = await call(routes[0]!, candidateA, "CANDIDATE");
    expect(candidateResponse.status).toBe(200);
    expect(await candidateResponse.json()).toMatchObject({ counts: { upcoming: 1, completed: 0 } });

    const applicationResponse = await call(routes[3]!, recruiterA, "RECRUITER");
    expect(applicationResponse.status).toBe(200);
    expect(await applicationResponse.json()).toMatchObject({
      application: { id: 1 },
      state: "NOT_SCHEDULED",
      interview: null,
    });
    expect(mocks.findApplication).toHaveBeenCalledWith(1);
  });

  it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) (
    "rejects unsafe POST meetingUrl %s",
    async (meetingUrl) => {
      const route = { ...routes[4]!, body: { ...scheduleBody, meetingUrl } };
      const response = await call(route, recruiterA, "RECRUITER");
      expect(response.status).toBe(400);
      expect(mocks.createInterview).not.toHaveBeenCalled();
    },
  );

  it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) (
    "rejects unsafe PATCH meetingUrl %s",
    async (meetingUrl) => {
      const route = { ...routes[5]!, body: { meetingUrl } };
      const response = await call(route, recruiterA, "RECRUITER");
      expect(response.status).toBe(400);
      expect(mocks.updateInterview).not.toHaveBeenCalled();
    },
  );

  it("ignores a client meetingUrl for IN_PERSON scheduling", async () => {
    const route: RouteCase = {
      ...routes[4]!,
      body: { ...scheduleBody, format: "IN_PERSON", location: "Office 9", meetingUrl: "https://stale.example.test" },
    };
    const response = await call(route, recruiterA, "RECRUITER");
    expect(response.status).toBe(201);
    expect(mocks.createInterview).toHaveBeenCalledWith(expect.objectContaining({
      format: "IN_PERSON",
      meetingUrl: null,
      location: "Office 9",
    }));
  });
});
