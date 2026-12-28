import "dotenv/config";
import { countAdmins, saveAdmin } from "@/lib/server/admin-account";
import { prisma } from "@/lib/server/prisma";

/** An admin for development and for a server without the wizard. setup.sh sets no password: the wizard asks for one. */
function getAdmin(): { email: string; password: string } | null {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, NODE_ENV } = process.env;
  if (email && password) return { email, password };
  return NODE_ENV === "development" ? { email: "admin@admin.com", password: "admin123" } : null;
}

async function main() {
  const admin = getAdmin();
  // This runs with every new version. Whoever is there keeps the password they chose.
  if (!admin || (await countAdmins()) > 0) return console.log("No admin was added.");
  await saveAdmin(admin.email, admin.password);
  console.log("Admin created:", admin.email);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
