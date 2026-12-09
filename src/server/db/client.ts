import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { env } from "@/server/config/env";
import * as schema from "./schema";

/**
 * Database access is isolated here. Swapping to another Postgres host (e.g.
 * Azure Database for PostgreSQL with node-postgres) only requires changing
 * this file.
 */
let instance: NeonHttpDatabase<typeof schema> | undefined;

export function db(): NeonHttpDatabase<typeof schema> {
  if (!instance) {
    instance = drizzle({ client: neon(env().DATABASE_URL), schema });
  }
  return instance;
}
