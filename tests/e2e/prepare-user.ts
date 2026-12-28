import { Pool } from "pg";

/** Runs a query on the database of the app under test. Requires DATABASE_URL. */
async function query(sql: string, values: (string | boolean)[]): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for this e2e helper");
  }
  const pool = new Pool({ connectionString });
  try {
    await pool.query(sql, values);
  } finally {
    await pool.end();
  }
}

/** Sets email_verified, so flows that require a verified account can proceed. */
export async function markUserEmailVerified(email: string): Promise<void> {
  await query('UPDATE "User" SET email_verified = true WHERE email = $1', [email.toLowerCase()]);
}

/** Closed is the default. A test that opens it closes it again. */
export async function setSignup(open: boolean): Promise<void> {
  await query(`INSERT INTO "SiteConfig" (id, signup_enabled, "updatedAt") VALUES ('site', $1, now()) ON CONFLICT (id) DO UPDATE SET signup_enabled = $1`, [open]);
}

/** So a test can open the pages of an admin too. Delete the account afterwards. */
export async function makeSuperAdmin(email: string): Promise<void> {
  await query('UPDATE "User" SET "superAdmin" = true WHERE email = $1', [email.toLowerCase()]);
}

export async function deleteUser(email: string): Promise<void> {
  await query('DELETE FROM "User" WHERE email = $1', [email.toLowerCase()]);
}
