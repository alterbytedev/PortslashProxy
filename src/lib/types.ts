import type { Prisma } from "@/generated/prisma";

export type SiteConfig = Prisma.SiteConfigGetPayload<Record<string, never>>;
export type UserSummary = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    superAdmin: true;
    emailVerified: true;
    createdAt: true;
    updatedAt: true;
  };
}>;

/** One line of the error list. Built by `listErrorPage`, shown by `ErrorTable`. */
export interface ErrorIssueRow {
  id: string;
  name: string;
  message: string;
  location: string | null;
  route: string | null;
  count: number;
  lastSeenAt: Date;
  resolved: boolean;
}

/** One line under the bell. */
export interface NotificationRow {
  id: string;
  title: string;
  text: string | null;
  href: string | null;
  isRead: boolean;
  createdAt: Date;
}

/** The same record as the browser gets it from an API route: JSON has no dates. */
export type FromApi<T> = { [Key in keyof T]: T[Key] extends Date ? string : T[Key] };

/** A web app on this server without a route, as services/proxy found it. `program` is "" when unknown. */
export interface RunningApp {
  port: number;
  program: string;
}

/** One route, as services/proxy tells it. `name` is "" for the one on /. */
export interface ProxyRoute {
  name: string;
  backend: string;
  /** The other servers, which take turns with `backend`. */
  more: string[];
  /** A visitor stays on the same server. */
  sticky: boolean;
  access: "login" | "password" | "public";
  password: { user: string } | null;
  /** With "login", the only accounts that get in besides admins. Empty: every account. */
  people: string[];
  keep_prefix: boolean;
  /** On `https://name.<domain for apps>/`, and not below a path. */
  own_address: boolean;
  enabled: boolean;
  /** Null: the setting for all routes. */
  max_upload_mb: number | null;
  timeout: number | null;
  /** Null: 5 seconds with several servers, else what Nginx does by itself. */
  connect_timeout: number | null;
  /** Nginx takes a whole upload before the app gets it. */
  request_buffering: boolean;
  /** Nginx takes the answer of the app faster than the visitor reads it. */
  buffering: boolean;
  /** Extra headers that go to the app. */
  headers: { name: string; value: string }[];
  /** In seconds, as Unix counts. */
  expires_at: number | null;
  old_names: string[];
}

/** Which routes answer now. `servers`: each server of a route with several, `backend` first. */
export interface RouteStatuses {
  up: Record<string, boolean>;
  servers: Record<string, boolean[]>;
  /** Each server of a TCP or UDP service, by its name. UDP is not in it: it cannot be checked. */
  services: Record<string, boolean[]>;
}

/** The firewall on this server. `ufw`: portslash opens the ports itself. See services/proxy/firewall.py */
export type Firewall = "ufw" | "ufw-manual" | "firewalld" | "none";

/** What the form of a TCP or UDP service has to know about this server. */
export interface StreamSetup {
  /** Whether setup.sh prepared Nginx for TCP and UDP. */
  ready: boolean;
  /** The name or IP address that people put before the port. */
  host: string;
  lowestPort: number;
  firewall: Firewall;
}

/** A port of this server that leads to one or more servers, over TCP or UDP. */
export interface StreamService {
  name: string;
  protocol: "tcp" | "udp" | "both";
  /** The port that people connect to. */
  port: number;
  /** As `host:port`. They take turns. */
  servers: string[];
  /** The IP addresses and ranges that can connect. Empty: anyone. */
  allow: string[];
  enabled: boolean;
}

/** What a route has when it says nothing else. */
export interface ProxySettings {
  access: ProxyRoute["access"];
  max_upload_mb: number;
  timeout: number;
  /** Where Nginx waits for a tunnel, on this server only. */
  tunnel_port: number;
  /** Null: only a tunnel leads here. */
  https_port: number | null;
}

/** The domain below which an app can have an address of its own. */
export interface AppsDomain {
  /** `direct`: the names point to this server. */
  kind: "tunnel" | "direct";
  domain: string;
}

/** How people reach this server. */
export interface ServerAddress {
  kind: "ip" | "domain" | "tunnel";
  /** Without a slash at the end. */
  url: string;
}
