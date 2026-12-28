-- Tenants, their roles, tasks and payments were parts of the template. portslash has admins and visitors.
-- What a tenant was told links to pages that are gone.
DELETE FROM "Notification" WHERE "tenantId" IS NOT NULL OR "href" LIKE '/dashboard/tenant%';

-- DropForeignKey
ALTER TABLE "ActivityLog" DROP CONSTRAINT "ActivityLog_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "BackgroundTask" DROP CONSTRAINT "BackgroundTask_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "BackgroundTask" DROP CONSTRAINT "BackgroundTask_userId_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "TenantInvite" DROP CONSTRAINT "TenantInvite_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "TenantMember" DROP CONSTRAINT "TenantMember_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "TenantMember" DROP CONSTRAINT "TenantMember_userId_fkey";

-- DropIndex
DROP INDEX "Notification_href_idx";

-- DropIndex
DROP INDEX "Notification_tenantId_idx";

-- AlterTable
ALTER TABLE "Notification" DROP COLUMN "tenantId";

-- AlterTable
ALTER TABLE "SiteConfig" DROP COLUMN "multi_tenant",
DROP COLUMN "new_user_role",
DROP COLUMN "payment_provider";

-- DropTable
DROP TABLE "ActivityLog";

-- DropTable
DROP TABLE "BackgroundTask";

-- DropTable
DROP TABLE "Payment";

-- DropTable
DROP TABLE "RoleAccess";

-- DropTable
DROP TABLE "Tenant";

-- DropTable
DROP TABLE "TenantInvite";

-- DropTable
DROP TABLE "TenantMember";

-- DropTable
DROP TABLE "WebhookMessage";

-- CreateTable
CREATE TABLE "EmailConfig" (
    "id" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "user" TEXT NOT NULL,
    "pass" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailConfig_pkey" PRIMARY KEY ("id")
);

