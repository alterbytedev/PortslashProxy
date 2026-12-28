import "dotenv/config";
import { randomBytes } from "node:crypto";
import { saveAdmin } from "@/lib/server/admin-account";
import { prisma } from "@/lib/server/prisma";
import { emailSchema } from "@/lib/validation/user";

/** `sudo portslash reset-admin you@example.com`: the way back in when nobody knows the password. */
async function main() {
  const email = emailSchema.safeParse(process.argv[2]);
  if (!email.success) throw new Error("Give an email address: portslash reset-admin you@example.com");
  const password = randomBytes(9).toString("base64url");
  const isNew = await saveAdmin(email.data, password);
  console.log(`${isNew ? "New admin" : "New password for"} ${email.data}: ${password}\nIt is shown only now. Change it under Settings, My account.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
