import "server-only"

import { cookies } from "next/headers"
import type { z } from "zod"

import { personalAppBaseUrl } from "@/lib/integrations/kvarteret-personal/base-url"
import { injectActiveTraceContext } from "@/lib/observability"
import { skiftlistaDemo } from "@/lib/skiftlista-demo"
import { codeBodySchema } from "../domain/types"

/**
 * Calls Kvarteret Personal's leader API (`/api/v1/shifts`) from the Next
 * server, as the logged-in leader.
 *
 * Personal sets its `kvarteret_session` cookie on `.samfunnetibergen.no`, so
 * the browser sends it here too. Only that cookie is forwarded, like
 * `features/event-statistics/server/access.ts`. Personal skips its CSRF check
 * under `/api/`, so every write carries `X-Skiftlista-Client`; a write that
 * changes a week sends the version it read as `If-Match` and gets the new one
 * back as `ETag`.
 */

const SESSION_COOKIE =
  process.env.PERSONAL_SESSION_COOKIE_NAME?.trim() || "kvarteret_session"
const CLIENT_HEADER = "X-Skiftlista-Client"
const TIMEOUT_MS = 8000

export type PersonalResult<T> =
  | { ok: true; data: T; version: number | null }
  | {
      ok: false
      status: number
      code: string
      data: Record<string, unknown>
    }

type Request = {
  method?: "GET" | "POST" | "PUT" | "DELETE"
  body?: unknown
  version?: number | null
}

export function shiftsUrl(path: string): string {
  return `${personalAppBaseUrl()}/api/v1/shifts${path}`
}

/** A page in Personal, such as `/` for Oversikt. */
export function personalPageUrl(path: string): string {
  // The hosted demo serves Personal's pages under this site's address.
  const base = skiftlistaDemo() ? "" : personalAppBaseUrl()
  return `${base}${path}`
}

export function personalLoginUrl(next = "/skiftlista"): string {
  return personalPageUrl(`/login?next=${encodeURIComponent(next)}`)
}

function versionFrom(response: Response): number | null {
  const etag = response.headers.get("ETag")?.replace(/^W\//, "")
  const value = etag ? Number(etag.replaceAll('"', "")) : Number.NaN
  return Number.isInteger(value) ? value : null
}

/**
 * One call to the leader API. A missing session or a 401 is
 * `login_required`; a network failure or an unreadable answer is
 * `unavailable`. Personal's own error codes come back as they are.
 */
export async function callShifts<T>(
  path: string,
  schema: z.ZodType<T> | null,
  { method = "GET", body, version }: Request = {},
): Promise<PersonalResult<T>> {
  const session = (await cookies()).get(SESSION_COOKIE)?.value
  if (!session) {
    return { ok: false, status: 401, code: "login_required", data: {} }
  }
  const headers: Record<string, string> = {
    Accept: "application/json",
    Cookie: `${SESSION_COOKIE}=${session}`,
  }
  if (method !== "GET") headers[CLIENT_HEADER] = "samfunnetibergen"
  if (body !== undefined) headers["Content-Type"] = "application/json"
  if (version !== undefined && version !== null) {
    headers["If-Match"] = `"${version}"`
  }
  injectActiveTraceContext(headers)

  let response: Response
  try {
    response = await fetch(shiftsUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    return { ok: false, status: 503, code: "unavailable", data: {} }
  }

  if (response.status === 401) {
    return { ok: false, status: 401, code: "login_required", data: {} }
  }
  if (!response.ok) {
    const parsed = codeBodySchema.safeParse(
      await response.json().catch(() => null),
    )
    return parsed.success
      ? { ok: false, status: response.status, ...parsed.data }
      : { ok: false, status: response.status, code: "unavailable", data: {} }
  }
  if (schema === null || response.status === 204) {
    return { ok: true, data: undefined as T, version: versionFrom(response) }
  }
  const parsed = schema.safeParse(await response.json().catch(() => null))
  return parsed.success
    ? { ok: true, data: parsed.data, version: versionFrom(response) }
    : { ok: false, status: 502, code: "unavailable", data: {} }
}
