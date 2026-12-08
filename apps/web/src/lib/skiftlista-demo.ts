/**
 * The hosted Skiftlista demo (branch skiftlista/demo-hosted, on the fork only; never on the real
 * site). With SKIFTLISTA_DEMO=1 the site shows the leader page and the app's day link, and
 * Personal's admin pages and login run under this site's address (next.config.ts). That way
 * testers log in once and move between Personal's Oversikt and the leader page: the session
 * cookie Personal sets is this site's own. The demo's Personal on Render and this site on Vercel
 * share no parent domain, so the cookie could not be shared otherwise.
 */

export function skiftlistaDemo(): boolean {
  return process.env.SKIFTLISTA_DEMO === "1"
}

/** The start of every address Personal's admin pages use, apart from Oversikt at "/". */
const PERSONAL_PREFIXES = [
  "/login",
  "/logout",
  "/static",
  "/media",
  "/images",
  "/volunteers",
  "/volunteer-applications",
  "/groups",
  "/courses",
  "/admin-accounts",
  "/email-deliveries",
  "/email-templates",
  "/feedback",
  "/my-account",
  "/impersonation",
  "/set-password",
  "/forgot-password",
  // Personal's own error reporting from its pages.
  "/api/v1/telemetry",
]

/** Personal's paths served through this site in the demo, as Next.js rewrite sources. */
export const DEMO_PERSONAL_PATHS = [
  "/",
  ...PERSONAL_PREFIXES.flatMap(prefix => [prefix, `${prefix}/:path*`]),
]

/**
 * Where a request goes in the demo: Personal, the pages the demo shows, or elsewhere (sent to
 * the leader page).
 */
export function demoRoute(
  pathname: string,
): "personal" | "shown" | "elsewhere" {
  if (
    pathname === "/" ||
    PERSONAL_PREFIXES.some(
      prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  ) {
    return "personal"
  }
  if (/^\/(?:(?:nb|en)\/)?skiftlista(?:\/|$)/.test(pathname)) return "shown"
  if (pathname.startsWith("/appen/")) return "shown"
  return "elsewhere"
}
