import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findCv: vi.fn(),
  findPublishedJob: vi.fn(),
  findSummary: vi.fn(),
  findDisplayNames: vi.fn(),
  createApplication: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("../src/modules/cvs/cv-repository.js", () => ({
  findCvByIdAndCandidateUserId: mocks.findCv,
  findCvForApplication: vi.fn(),
}));
vi.mock("../src/clients/jobs-client.js", () => ({
  findPublishedJob: mocks.findPublishedJob,
  findJobNotificationSummary: mocks.findSummary,
  findJobsAtActiveCompanies: vi.fn(), getRecruiterCompany: vi.fn(), listCompanyJobs: vi.fn(),
  verifyCompanyJob: vi.fn(), verifyRecruitingMembership: vi.fn(),
}));
vi.mock("../src/clients/metadata-client.js", () => ({ findDisplayNames: mocks.findDisplayNames }));
vi.mock("../src/events/rabbitmq-publisher.js", () => ({ publishDomainEvent: mocks.publish }));
vi.mock("../src/modules/applications/application-repository.js", () => ({
  countApplicationsByJobIds: vi.fn(), createApplication: mocks.createApplication,
  findApplicationById: vi.fn(), findCandidateApplications: vi.fn(), findApplicationChatContext: vi.fn(),
  findApplicationChatContexts: vi.fn(), findJobApplications: vi.fn(), updateApplicationStatus: vi.fn(),
}));
vi.mock("../src/modules/applications/assignment-repository.js", () => ({ findReassignmentQueue: vi.fn(), reassignApplication: vi.fn() }));

import { submitApplication } from "../src/modules/applications/application-service.js";

const candidateUserId = "10000000-0000-4000-8000-000000000001";
const persisted = {
  id: 71, jobId: 12, candidateUserId, jobTitle: "Snapshot Engineer", companyName: "Snapshot Co",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findCv.mockResolvedValue({ id: 4 });
  mocks.findPublishedJob.mockResolvedValue({ title: "Live title", companyName: "Live company" });
  mocks.findSummary.mockResolvedValue({
    jobId: 12, title: "Summary title", companyName: "Summary company", recruiterUserIds: ["20000000-0000-4000-8000-000000000002"],
  });
  mocks.findDisplayNames.mockResolvedValue(new Map([[candidateUserId, { id: candidateUserId, firstName: "  Jordan", lastName: "Lee  " }]]));
  mocks.createApplication.mockResolvedValue(persisted);
  mocks.publish.mockResolvedValue(undefined);
});

describe("ApplicationCreated publishing", () => {
  it("publishes a string-id event with snapshot fields and composed name after persistence", async () => {
    const order: string[] = [];
    mocks.createApplication.mockImplementation(async () => { order.push("persist"); return persisted; });
    mocks.publish.mockImplementation(async (_key: string, event: Record<string, unknown>) => {
      order.push("publish");
      expect(event).toMatchObject({ type: "ApplicationCreated", payload: {
        applicationId: "71", jobId: "12", jobTitle: "Snapshot Engineer", companyName: "Snapshot Co",
        candidateUserId, candidateName: "Jordan Lee",
        recruiterUserIds: ["20000000-0000-4000-8000-000000000002"],
      } });
    });
    const result = await submitApplication(candidateUserId, 12, 4);
    expect(result).toBe(persisted);
    await vi.waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(order).toEqual(["persist", "publish"]);
    expect(mocks.publish.mock.calls[0]?.[0]).toBe("application.created");
  });

  it("uses the fallback candidate name and still publishes when Identity lookup fails", async () => {
    mocks.findDisplayNames.mockRejectedValue(new Error("Identity unavailable"));
    await submitApplication(candidateUserId, 12, 4);
    await vi.waitFor(() => expect(mocks.publish).toHaveBeenCalledOnce());
    expect(mocks.publish.mock.calls[0]?.[1]).toMatchObject({ payload: { candidateName: "A candidate" } });
  });

  it.each([
    ["lookup failure", () => mocks.findSummary.mockRejectedValue(new Error("Jobs unavailable"))],
    ["empty recipients", () => mocks.findSummary.mockResolvedValue({ jobId: 12, title: "T", companyName: "C", recruiterUserIds: [] })],
  ])("returns the saved application when recruiter %s", async (_label, arrange) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    arrange();
    const result = await submitApplication(candidateUserId, 12, 4);
    expect(result).toBe(persisted);
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(
      "Cannot publish application.created: recruiter recipients unavailable", { applicationId: 71 },
    ));
    expect(mocks.publish).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
