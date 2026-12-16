import { describe, expect, it } from "vitest";
import { normalizeTimezone, toLocalSchedule, toUtcSchedule } from "../src/modules/interviews/interview-timezone.js";

describe("interview timezone helpers", () => {
  it.each([
    ["PST", "2026-01-15", "09:30", "2026-01-15T17:30:00.000Z"],
    ["EST", "2026-01-15", "09:30", "2026-01-15T14:30:00.000Z"],
    ["CST", "2026-01-15", "09:30", "2026-01-15T15:30:00.000Z"],
    ["GMT", "2026-01-15", "09:30", "2026-01-15T09:30:00.000Z"],
    ["CET", "2026-01-15", "09:30", "2026-01-15T08:30:00.000Z"],
  ] as const)("converts %s to UTC and back", (timezone, date, time, expectedUtc) => {
    const utc = toUtcSchedule({ date, time, timezone, durationMinutes: 30 });
    expect(utc.startsAt.toISOString()).toBe(expectedUtc);
    expect(toLocalSchedule(utc.startsAt, 30, timezone)).toEqual({ date, startTime: time, endTime: "10:00" });
  });

  it("normalizes timezone labels", () => {
    expect(normalizeTimezone("PST (UTC-8)")).toBe("PST");
    expect(normalizeTimezone("cet (utc+1)")).toBe("CET");
  });

  it("handles local date rollover in both UTC directions", () => {
    expect(toUtcSchedule({ date: "2026-01-02", time: "01:00", timezone: "PST", durationMinutes: 30 }).startsAt.toISOString())
      .toBe("2026-01-02T09:00:00.000Z");
    expect(toUtcSchedule({ date: "2026-01-02", time: "01:00", timezone: "CET", durationMinutes: 30 }).startsAt.toISOString())
      .toBe("2026-01-02T00:00:00.000Z");
    expect(toUtcSchedule({ date: "2026-01-02", time: "23:30", timezone: "PST", durationMinutes: 30 }).startsAt.toISOString())
      .toBe("2026-01-03T07:30:00.000Z");
    expect(toUtcSchedule({ date: "2026-01-02", time: "23:30", timezone: "CET", durationMinutes: 30 }).startsAt.toISOString())
      .toBe("2026-01-02T22:30:00.000Z");
  });

  it("validates leap days and real calendar dates", () => {
    expect(toUtcSchedule({ date: "2028-02-29", time: "12:00", timezone: "GMT", durationMinutes: 30 }).startsAt.toISOString())
      .toBe("2028-02-29T12:00:00.000Z");
    for (const date of ["2026-02-29", "2026-04-31", "2026-02-30", "2026-13-01"]) {
      expect(() => toUtcSchedule({ date, time: "12:00", timezone: "GMT", durationMinutes: 30 })).toThrow();
    }
  });

  it("computes end time across an hour and midnight", () => {
    const schedule = toUtcSchedule({ date: "2026-06-01", time: "23:30", timezone: "GMT", durationMinutes: 45 });
    expect(schedule.endsAt.toISOString()).toBe("2026-06-02T00:15:00.000Z");
    expect(toLocalSchedule(schedule.startsAt, 45, "GMT")).toEqual({ date: "2026-06-01", startTime: "23:30", endTime: "00:15" });
  });
});
