import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { requireEnv } from "./src/config.ts";

export default defineConfig({
  schema: "./src/infra/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: requireEnv("DATABASE_URL"),
  },
});
