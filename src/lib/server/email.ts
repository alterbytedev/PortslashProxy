import "server-only";

import { cache } from "react";
import { after } from "next/server";
import nodemailer from "nodemailer";
import { siteConfig } from "@/config/site";
import { env } from "@/config/env";
import { prisma } from "./prisma";
import { reportError } from "./report-error";

interface Smtp {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export const EMAIL_ID = "email";

/** What an admin filled in under Settings, else the `SMTP_*` settings of the server. Null: this site sends no email. */
async function readSmtp(): Promise<Smtp | null> {
  const saved = await prisma.emailConfig.findUnique({ where: { id: EMAIL_ID } });
  if (saved) return saved;
  const { SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: from } = env;
  return host && user && pass && from ? { host, port, user, pass, from } : null;
}

/** While developing without SMTP, emails are printed in the terminal instead. */
const printsEmail = !env.isProduction;

/** False on a server without email: do not tell people that an email is on its way. */
export const isEmailReady = cache(async (): Promise<boolean> => printsEmail || (await readSmtp()) !== null);

/**
 * Keeps the server awake until an email is sent, without making the visitor
 * wait. How long an answer takes must not tell whether an account exists.
 */
export function sendInBackground(sending: Promise<unknown>): void {
  try {
    after(() => sending);
  } catch {
    // Outside a request nothing is about to stop, so there is nothing to keep awake.
  }
}

/**
 * Sends with Nodemailer, or prints to the terminal while developing. Returns
 * whether it was sent. A failure is in the error log and is never thrown.
 */
export async function sendEmail({
  to,
  subject,
  text,
  html,
}: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<boolean> {
  const smtp = await readSmtp();
  if (!smtp && printsEmail) {
    // The link on a line of its own, so that a terminal lets you click it.
    const body = text.replace(/\s*(https?:\/\/\S+)/g, "\n\n  $1\n");
    console.log(`\n--- Email, not sent: SMTP is not set up ---\nTo: ${to}\nSubject: ${subject}\n\n${body}\n---\n`);
    return true;
  }

  if (!smtp) {
    await reportError(new Error("Email not sent: no mail server is set up"), "email");
    return false;
  }

  const { host, port, user, pass, from } = smtp;
  const transporter = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });

  try {
    await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });
    return true;
  } catch (error) {
    await reportError(error, "email");
    return false;
  }
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** For someone whose account was made by an admin. */
export async function sendWelcomeEmail(email: string, passwordLink: string): Promise<boolean> {
  return sendEmail({
    to: email,
    subject: `Your account at ${siteConfig.name}`,
    text: `An account was made for you at ${siteConfig.name}. Choose your password within 7 days: ${passwordLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Your account at ${escapeHtml(siteConfig.name)}</h2>
        <p style="color: #4b5563; line-height: 1.5;">An account was made for you with this email address. Choose a password to start.</p>
        <div style="margin: 32px 0;">
          <a href="${passwordLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Choose password</a>
        </div>
        <p style="color: #9ca3af; font-size: 12px;">This link works for 7 days. After that, ask for a new one on the sign-in page. If you did not expect this, you can ignore this email.</p>
      </div>
    `,
  });
}

/** Password reset link as sent by Better Auth (`sendResetPassword` callback). */
export async function sendPasswordResetEmail(email: string, resetLink: string): Promise<boolean> {
  return sendEmail({
    to: email,
    subject: "Reset your password",
    text: `Reset your password by clicking this link: ${resetLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Reset your password</h2>
        <p style="color: #4b5563; line-height: 1.5;">Someone asked to reset your password. Click the button below to choose a new password.</p>
        <div style="margin: 32px 0;">
          <a href="${resetLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Reset password</a>
        </div>
        <p style="color: #6b7280; font-size: 14px;">If the button doesn't work, copy and paste this link into your browser:</p>
        <p style="color: #6b7280; font-size: 14px; word-break: break-all;">${resetLink}</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 32px 0;" />
        <p style="color: #9ca3af; font-size: 12px;">This link works for one hour. Your password stays the same until you choose a new one.</p>
      </div>
    `,
  });
}

/** Verification link as sent by Better Auth (`sendVerificationEmail` callback). */
export async function sendVerificationEmailLink(email: string, verifyLink: string): Promise<boolean> {
  return sendEmail({
    to: email,
    subject: "Verify your email",
    text: `You have an account at ${siteConfig.name}. Confirm that this is your email address: ${verifyLink}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827; margin-top: 0;">Verify your email</h2>
        <p style="color: #4b5563; line-height: 1.5;">You have an account at ${siteConfig.name}. Click the button below to confirm that this is your email address.</p>
        <div style="margin: 32px 0;">
          <a href="${verifyLink}" style="background-color: #111827; color: #ffffff; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 500; display: inline-block;">Verify Email</a>
        </div>
        <p style="color: #6b7280; font-size: 14px;">If the button doesn't work, copy and paste this link into your browser:</p>
        <p style="color: #6b7280; font-size: 14px; word-break: break-all;">${verifyLink}</p>
        <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 32px 0;" />
        <p style="color: #9ca3af; font-size: 12px;">This link works for one hour.</p>
      </div>
    `,
  });
}

