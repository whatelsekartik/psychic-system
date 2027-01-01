import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const globalForDb = globalThis as typeof globalThis & { __briefreadyPool?: Pool };

// Optional future sync adapter. Do not initialize during Next.js build.
export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required for database synchronization");
  const pool = globalForDb.__briefreadyPool ??= new Pool({ connectionString });
  return drizzle(pool);
}
