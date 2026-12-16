import { describe, expect, it } from "vitest";
import { AppError } from "../src/utils/app-error.js";
import {
  parsePositiveIntId,
  validateCreateInterviewInput,
  validateDecisionInput,
  validateResolvedSchedule,
  validateStatusTab,
  validateUpdateInterviewInput,
} from "../src/modules/interviews/interview-validation.js";

const createBody = {
  applicationId: "12",
  date: "2026-07-10",
  time: "14:30",
  timezone: "PST (UTC-8)",
  durationMinutes: 45,
  format: "VIDEO",
  meetingUrl: "https://meet.example.test/room",
};

describe("interview validators", () => {
  it("validates create inputs and ignores format-mismatched fields", () => {
    expect(validateCreateInterviewInput({ ...createBody, location: "ignored" })).toMatchObject({
      applicationId: 12, timezone: "PST", format: "VIDEO", location: null,
    });
    expect(validateCreateInterviewInput({
      ...createBody, format: "IN_PERSON", location: "Office 4", meetingUrl: "javascript:alert(1)",
    })).toMatchObject({ format: "IN_PERSON", meetingUrl: null, location: "Office 4" });
  });

  it.each(["javascript:alert(1)", "ftp://files.example.test/file", `https://example.test/${"a".repeat(2049)}`])(
    "rejects unsafe or oversized URL %s", (meetingUrl) => {
      expect(() => validateCreateInterviewInput({ ...createBody, meetingUrl })).toThrow(AppError);
    },
  );

  it("validates partial updates and resolved format details", () => {
    expect(validateUpdateInterviewInput({ time: "09:15", durationMinutes: "60" })).toEqual({ time: "09:15", durationMinutes: 60 });
    expect(() => validateUpdateInterviewInput({})).toThrow(AppError);
    expect(() => validateUpdateInterviewInput({ surprise: true })).toThrow(AppError);
    expect(validateResolvedSchedule({ format: "VIDEO", meetingUrl: " https://meet.example.test/x ", location: null }))
      .toEqual({ format: "VIDEO", meetingUrl: "https://meet.example.test/x", location: null });
    expect(validateResolvedSchedule({ format: "IN_PERSON", meetingUrl: null, location: " HQ " }))
      .toEqual({ format: "IN_PERSON", meetingUrl: null, location: "HQ" });
  });

  it("validates decisions, tabs, and positive route ids", () => {
    expect(validateDecisionInput({ decision: "ACCEPTED" })).toEqual({ decision: "ACCEPTED" });
    expect(validateDecisionInput({ decision: "REJECTED" })).toEqual({ decision: "REJECTED" });
    expect(() => validateDecisionInput({ decision: "SUBMITTED" })).toThrow(AppError);
    expect(validateStatusTab(undefined)).toBe("upcoming");
    expect(validateStatusTab("")).toBe("upcoming");
    expect(validateStatusTab("COMPLETED")).toBe("completed");
    expect(validateStatusTab("Upcoming")).toBe("upcoming");
    expect(() => validateStatusTab("all")).toThrow(AppError);
    expect(parsePositiveIntId("42", "interviewId")).toBe(42);
    expect(() => parsePositiveIntId("2147483648")).toThrow(AppError);
    expect(() => parsePositiveIntId("0")).toThrow(AppError);
    expect(() => parsePositiveIntId("1.2")).toThrow(AppError);
  });
});
