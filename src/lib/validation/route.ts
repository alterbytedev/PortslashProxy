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
export const routeSchema = z
  .object({
    name,
    backend: backendSchema,
    /** Other servers that take turns with `backend`. An empty field counts as none. */
    more: z.array(z.string().trim().max(300)).max(9, "A route has 10 servers at most"),
    sticky: z.boolean(),
    access: z.enum(ACCESS, "Choose who can open it"),
    /** With "login": only the people in `people`, and admins. */
    limited: z.boolean(),
    people: z.array(z.string()).max(100, "Choose 100 people at most"),
    user: z.string().trim().max(40).optional(),
    password: z.string().max(128).optional(),
    /** Only when the name of a route changes. */
    redirect: z.boolean(),
    keepPrefix: z.boolean(),
    /** An address of its own, and not below a path. */
    ownAddress: z.boolean(),
    maxUploadMb: z.number().int("Enter a whole number").min(1).max(100_000).optional(),
    timeout: z.number().int("Enter a whole number").min(1).max(86_400).optional(),
    connectTimeout: z.number().int("Enter a whole number").min(1, "At least 1").max(75, "75 seconds at most").optional(),
    requestBuffering: z.boolean(),
    buffering: z.boolean(),
    /** The extra headers: a name and a value with the same number belong together. Both empty counts as none. */
    headerName: z.array(z.string().max(64).regex(/^([A-Za-z][A-Za-z0-9-]*)?$/, "A header name has letters, numbers and dashes, such as X-Api-Key")).max(20, "20 headers at most"),
    headerValue: z.array(z.string().max(500, "A value has 500 characters at most")).max(20),
    /** Seconds from now, "never", or "keep" for what it was. */
    expires: z.string().regex(/^(keep|never|\d{1,8})$/),
  })
  .superRefine(({ headerName, headerValue }, context) => {
    const wrong = headerName.some((name, at) => {
      const value = headerValue[at] ?? "";
      // The same as HEADER_VALUE in services/proxy/routes.py, which has the last word.
      return (name || value) && (!name || !value.trim() || !/^(?:(?![;{}"'$\\])[ -~])+$/.test(value));
    });
    if (wrong) context.addIssue({ code: "custom", path: ["headerName"], message: "Each header needs a name and a value. A value cannot have a line break or ; { } \" ' $ \\" });
  })
  .refine(({ access, limited, people }) => access !== "login" || !limited || people.length > 0, {
    path: ["people"],
    message: "Choose at least one person",
  });
export type RouteForm = z.output<typeof routeSchema>;
