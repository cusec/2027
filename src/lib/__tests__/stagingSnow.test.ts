import { describe, expect, it } from "vitest";
import { isStagingSnowEnabled } from "../stagingSnow";
import { firstSnowLanding, settleSnow, snowDepth } from "../../app/components/v2/Snow/snowPhysics";

function ledge(top: number) {
  return { left: 20, right: 120, top, depths: new Float32Array(7) };
}

describe("staging snowfall", () => {
  it("runs in the staging preview and in explicitly enabled local development", () => {
    expect(isStagingSnowEnabled({ NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "staging" })).toBe(true);
    expect(isStagingSnowEnabled({ NODE_ENV: "development", PREVIEW_STAGING_SNOW: "true" })).toBe(true);
  });

  it("stays off in production, other previews, and regular development", () => {
    const optIn = { PREVIEW_STAGING_SNOW: "true" };
    expect(isStagingSnowEnabled({ ...optIn, NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "staging" })).toBe(false);
    expect(isStagingSnowEnabled({ ...optIn, NODE_ENV: "production", VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "other" })).toBe(false);
    expect(isStagingSnowEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isStagingSnowEnabled({ ...optIn, NODE_ENV: "production" })).toBe(false);
  });

  it("catches the first ledge in the flake's path and raises its surface as snow settles", () => {
    const upper = ledge(35);
    const lower = ledge(90);
    expect(firstSnowLanding([lower, upper], 70, 0, 100)).toBe(upper);
    expect(firstSnowLanding([upper, lower], 125, 0, 100)).toBeUndefined();
    expect(settleSnow(upper, 70, 3)).toBe(0);
    expect(snowDepth(upper, 70)).toBe(3);
    expect(firstSnowLanding([upper, lower], 70, 30, 33)).toBe(upper);
  });

  it("sheds snow from both shoulders and from a full pile, without adding depth", () => {
    const bank = ledge(90);
    expect(settleSnow(bank, 23, 2)).toBe(-1);
    expect(settleSnow(bank, 117, 2)).toBe(1);
    expect(snowDepth(bank, 23)).toBe(0);
    for (let i = 0; i < 4; i++) expect(settleSnow(bank, 70, 3)).toBe(0);
    expect(settleSnow(bank, 70, 3)).toBe(-1);
    expect(snowDepth(bank, 70)).toBe(11);
  });
});
