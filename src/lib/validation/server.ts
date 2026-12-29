import { z } from "zod";
import { ACCESS } from "./route";
import { emailSchema } from "./user";

export const ADDRESS_KINDS = ["domain", "ip", "tunnel"] as const;

/** The proxy checks the address itself, see services/proxy/address.py */
export const addressSchema = z.object({
  kind: z.enum(ADDRESS_KINDS, "Choose how people reach this server"),
  address: z.string().trim().min(1, "Enter the address").max(300),
});
export type AddressForm = z.output<typeof addressSchema>;

export const APPS_KINDS = ["tunnel", "direct"] as const;

/** The domain for apps with an address of their own. */
export const appsSchema = z.object({
  appsKind: z.enum(APPS_KINDS, "Choose how the domain leads here"),
  domain: z.string().trim().min(1, "Enter your domain, such as example.com").max(250),
});
export type AppsForm = z.output<typeof appsSchema>;

const access = z.enum(ACCESS, "Choose who can open new routes").refine((value) => value !== "password", "A password is chosen for each route");

/** What a route has when it says nothing else. */
export const defaultsSchema = z.object({
  access,
  maxUploadMb: z.number("Enter a number").int("Enter a whole number").min(1).max(100_000),
  timeout: z.number("Enter a number").int("Enter a whole number").min(1).max(86_400),
});
export type DefaultsForm = z.output<typeof defaultsSchema>;

/** The last step of the wizard. */
export const securitySchema = z.object({ access, twoFactorEnabled: z.boolean() });

export const emailConfigSchema = z.object({
  host: z.string().trim().min(1, "Enter the mail server").max(255),
  port: z.number("Enter a number").int().min(1).max(65_535),
  user: z.string().trim().min(1, "Enter the username").max(255),
  /** Empty: keep the one there is. */
  pass: z.string().max(500).optional(),
  from: emailSchema,
});

const MAX_BACKUP = 900_000;

export const backupSchema = z.object({
  file: z.instanceof(File, { message: "Choose a backup" }).refine(({ size }) => size <= MAX_BACKUP, "This file is too large for a backup"),
});
