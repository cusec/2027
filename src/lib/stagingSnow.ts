export function isStagingSnowEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (env.VERCEL_ENV) {
    return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "staging";
  }
  return env.NODE_ENV === "development" && env.PREVIEW_STAGING_SNOW === "true";
}
