// Applies any migrations in ./drizzle (made by `npm run db:generate`) that
// DATABASE_URL hasn't had yet; drizzle records applied ones in
// drizzle.__drizzle_migrations. Run with `npm run db:migrate`.
//
// The Neon HTTP driver has no transactions, so a migration that fails part
// way is not rolled back - fix the database by hand before re-running.
import { migrate } from "drizzle-orm/neon-http/migrator";
import { requireEnv } from "../src/config.ts";
import { createDb } from "../src/infra/db/index.ts";

await migrate(createDb(requireEnv("DATABASE_URL")), {
  migrationsFolder: "./drizzle",
});
console.log("Migrations applied");
