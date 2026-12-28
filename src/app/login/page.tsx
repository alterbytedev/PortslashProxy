import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { AuthLink } from "@/components/auth/auth-link";
import { AuthPageLayout } from "@/components/auth/auth-page-layout";
import { SsoButton } from "@/components/auth/sso-button";
import { OrPassword } from "@/components/auth/or-password";
import { PasskeyButton } from "@/components/auth/passkey-button";
import { Callout } from "@/components/ui";
import { SSO_ERRORS } from "@/config/auth-paths";
import { sso } from "@/config/sso";
import { isEmailReady } from "@/lib/server/email";
import { isForgotPasswordEnabled, isPasskeyAllowed, isSignupEnabled } from "@/lib/server/site-config";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your account",
};

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ verify?: string; reset?: string; callbackUrl?: string; error?: string }>;
}) {
  const signupEnabled = await isSignupEnabled();
  const forgotPasswordEnabled = (await isForgotPasswordEnabled()) && (await isEmailReady());
  const passkeyEnabled = await isPasskeyAllowed();
  const params = await searchParams;

  return (
    <AuthPageLayout
      title="Sign in"
      description="Enter your credentials to access your account."
      footer={
        <p className="w-full text-center text-sm text-muted-foreground">
          {signupEnabled ? (
            <>
              Don&apos;t have an account?{" "}
              <AuthLink href="/signup">Sign up</AuthLink>
            </>
          ) : (
            "No account yet? Ask an admin of this server."
          )}
        </p>
      }
    >
      {params.reset === "success" && (
        <p className="mb-4 text-center text-sm text-muted-foreground">
          Your password was updated. You can sign in below.
        </p>
      )}
      {params.verify === "first" && (
        <Callout className="mb-4">
          To verify your email, sign in first, then open the link in the email again. Did you not sign up yourself? Use &quot;Forgot password&quot;.
        </Callout>
      )}
      {/* Only our own words: anyone can put a text in the address. */}
      {params.error && (
        <Callout variant="destructive" className="mb-4">
          {(Object.hasOwn(SSO_ERRORS, params.error) && SSO_ERRORS[params.error]) || `Signing in with ${sso?.name ?? "the other website"} did not work. Try again.`}
        </Callout>
      )}
      {sso && <SsoButton name={sso.name} callbackUrl={params.callbackUrl} />}
      {passkeyEnabled && <PasskeyButton callbackUrl={params.callbackUrl} />}
      {(sso || passkeyEnabled) && <OrPassword />}
      <LoginForm showForgotPassword={forgotPasswordEnabled} callbackUrl={params.callbackUrl} />
    </AuthPageLayout>
  );
}
