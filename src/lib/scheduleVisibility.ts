export function isPublicScheduleEnabled(env: NodeJS.ProcessEnv = process.env) {
  if (env.SCHEDULE_ENABLED !== undefined) return env.SCHEDULE_ENABLED === "true";
  if (env.VERCEL_ENV === "preview") return env.VERCEL_GIT_COMMIT_REF === "staging";
  return !env.VERCEL_ENV && env.NODE_ENV === "development";
}
