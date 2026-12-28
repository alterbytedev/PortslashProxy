import type { Metadata } from "next";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";
import { ButtonLink } from "@/components/ui/button-link";

export const metadata: Metadata = {
  title: "Forbidden",
  description: "You do not have permission to access this page.",
};

export default function ForbiddenPage() {
  return (
    <AuthPageLayout
      title="You can't open this page"
      description="It is only for admins."
      footer={
        <ButtonLink href="/dashboard" className="w-full">
          Back to dashboard
        </ButtonLink>
      }
    />
  );
}
