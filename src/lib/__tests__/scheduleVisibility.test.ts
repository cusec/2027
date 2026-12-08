import { describe, expect, it } from "vitest";
import { isPublicScheduleEnabled } from "../scheduleVisibility";

describe("public schedule visibility", () => {
  it("is closed on production and non-staging previews by default", () => {
    expect(isPublicScheduleEnabled({ NODE_ENV: "production", VERCEL_ENV: "production" })).toBe(false);
    expect(isPublicScheduleEnabled({
      NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feature",
    })).toBe(false);
    expect(isPublicScheduleEnabled({ NODE_ENV: "production" })).toBe(false);
  });

  it("is open on staging and local development by default", () => {
    expect(isPublicScheduleEnabled({
      NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging",
    })).toBe(true);
    expect(isPublicScheduleEnabled({ NODE_ENV: "development" })).toBe(true);
  });

  it("uses the explicit flag when set", () => {
    expect(isPublicScheduleEnabled({
      NODE_ENV: "production", VERCEL_ENV: "production", SCHEDULE_ENABLED: "true",
    })).toBe(true);
    expect(isPublicScheduleEnabled({
      NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging", SCHEDULE_ENABLED: "false",
    })).toBe(false);
  });
});
