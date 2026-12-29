import { z } from "zod";

/** Who may open an app. The same words as in services/proxy/routes.py */
export const ACCESS = ["login", "password", "public"] as const;
export type Access = (typeof ACCESS)[number];

const name = z
  .string()
  .trim()
  .min(1, "Enter a name")
  .regex(/^(\/|\/?[a-z0-9][a-z0-9-]{0,39}\/?)$/, "Use small letters, numbers and dashes, 40 at most");

export const backendSchema = z.string().trim().min(1, "Enter where the app runs, such as 4001 or 192.168.1.20:8080").max(300);

/** What the form checks. The proxy checks everything again: it is the only one that changes Nginx. */
export const routeSchema = z.object({
  name,
  backend: backendSchema,
  access: z.enum(ACCESS, "Choose who can open it"),
  user: z.string().trim().max(40).optional(),
  password: z.string().max(128).optional(),
  /** Only when the name of a route changes. */
  redirect: z.boolean(),
  keepPrefix: z.boolean(),
  /** An address of its own, and not below a path. */
  ownAddress: z.boolean(),
  maxUploadMb: z.number().int("Enter a whole number").min(1).max(100_000).optional(),
  timeout: z.number().int("Enter a whole number").min(1).max(86_400).optional(),
  /** Seconds from now, "never", or "keep" for what it was. */
  expires: z.string().regex(/^(keep|never|\d{1,8})$/),
});
export type RouteForm = z.output<typeof routeSchema>;
