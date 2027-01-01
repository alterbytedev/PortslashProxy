import { z } from "zod";

/** What a TCP or UDP service speaks. The same words as in services/proxy/streams.py */
export const PROTOCOLS = ["tcp", "udp", "both"] as const;
export type Protocol = (typeof PROTOCOLS)[number];

/** What the form checks. The proxy checks everything again: it is the only one that changes Nginx. */
export const serviceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a name")
      .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "Use small letters, numbers and dashes, 40 at most"),
    protocol: z.enum(PROTOCOLS, "Choose TCP, UDP or both"),
    port: z.number("Enter the port that people connect to").int("Enter a whole number").min(1, "A port is a number from 1 to 65535").max(65_535, "A port is a number from 1 to 65535"),
    /** An empty field counts as none. */
    servers: z.array(z.string().trim().max(300)).max(10, "A service has 10 servers at most"),
    who: z.enum(["only", "anyone"], "Choose who can connect"),
    /** IP addresses and ranges, with spaces, commas or lines between them. */
    allow: z.string().max(3000).optional(),
  })
  .refine(({ servers }) => servers.some(Boolean), { path: ["servers"], message: "Enter at least one server" })
  .refine(({ who, allow }) => who === "anyone" || Boolean(allow?.trim()), { path: ["allow"], message: "Enter at least one IP address, or choose that anyone can connect" });
export type ServiceForm = z.output<typeof serviceSchema>;
