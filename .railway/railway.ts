import { defineRailway, github, postgres, preserve, project, redis, service } from "railway/iac";

// Railway's config as code. It is optional: docs/DEPLOY.md also explains the dashboard route.
// Before using it, run `npm install --no-save railway`.
const SINGAPORE = "asia-southeast1-eqsg3a"; // The Railway region nearest to India.

export default defineRailway(() => {
  const database = postgres("Postgres");
  const cache = redis("Redis");
  const web = service("krikbuzz-live", {
    source: github("manujtakkar/krikbuzz-live", { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    replicas: { [SINGAPORE]: 1 },
    env: {
      DATABASE_URL: database.env.DATABASE_URL,
      REDIS_URL: cache.env.REDIS_URL,
      TRUST_PROXY: "true",
      COMMENTARY_WARMING: "true",
      RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "15",
      // `preserve()` keeps the values set in the dashboard, so no secret is ever in this file.
      JWT_SECRET: preserve(),
      ADMIN_EMAIL: preserve(),
      ADMIN_PASSWORD: preserve(),
      GEMINI_API_KEY: preserve(),
      GEMINI_MODEL: preserve(),
      GROQ_API_KEY: preserve(),
      VAPID_PUBLIC_KEY: preserve(),
      VAPID_PRIVATE_KEY: preserve(),
      VAPID_SUBJECT: preserve(),
    },
  });
  return project("krikbuzz-live", { resources: [database, cache, web] });
});
