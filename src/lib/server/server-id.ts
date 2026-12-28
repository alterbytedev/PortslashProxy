import "server-only";

import { createHmac } from "node:crypto";
import { env } from "@/config/env";

/** Tells this server from others, at `/api/health`. Says nothing about the secret. */
export const SERVER_ID = createHmac("sha256", env.BETTER_AUTH_SECRET).update("server-id").digest("hex").slice(0, 16);

/** The address that this dashboard started with. */
export const ORIGIN = new URL(env.APP_URL).origin;
