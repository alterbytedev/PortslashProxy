import { BASE_PATH } from "@/config/base-path";
import type { ApiResponse } from "./api-types";

/**
 * `url` is an address such as `/api/tasks`. Next.js adds the base path to links, not to `fetch`.
 * Typed fetch helper with JSON parsing and error extraction.
 * Expects API to return { data } on success or { error } on failure.
 */
export async function apiFetch<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(BASE_PATH + url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const json = (await res.json().catch(() => ({}))) as ApiResponse<T>;

  if (!res.ok || "error" in json) {
    const message = "error" in json ? json.error : `Request failed: ${res.status}`;
    throw new Error(message);
  }

  return json.data;
}

/**
 * Fetch a list. Expects API to return { data: T[], total: number } on success.
 */
export async function apiFetchList<T>(
  url: string,
  options?: RequestInit
): Promise<{ data: T[]; total: number }> {
  const res = await fetch(BASE_PATH + url, options);

  const json = (await res.json().catch(() => ({}))) as
    | { data: T[]; total: number }
    | { error: string };

  if (!res.ok || "error" in json) {
    const message = "error" in json ? json.error : `Request failed: ${res.status}`;
    throw new Error(message);
  }

  return { data: json.data, total: json.total };
}
