/**
 * The hosted Skiftlista demo (branch skiftlista/demo-hosted, on the fork only; never on the real
 * site). With SKIFTLISTA_DEMO=1 the site shows only the leader page and the app's day link, and
 * Personal's login runs under this site's address (next.config.ts), so the session cookie Personal
 * sets is this site's own cookie. The demo's Personal on Render and this site on Vercel share no
 * parent domain, so the cookie could not be shared otherwise.
 */

export function skiftlistaDemo(): boolean {
  return process.env.SKIFTLISTA_DEMO === "1"
}

/** Personal's paths served through this site in the demo. */
export const DEMO_PERSONAL_PATHS = ["/login", "/login/:path*", "/static/:path*"]

/**
 * Where a request goes in the demo: Personal's login, the pages the demo shows, or elsewhere
 * (sent to the leader page).
 */
export function demoRoute(
  pathname: string,
): "personal" | "shown" | "elsewhere" {
  if (pathname === "/login" || pathname.startsWith("/login/")) return "personal"
  if (/^\/(?:(?:nb|en)\/)?skiftlista(?:\/|$)/.test(pathname)) return "shown"
  if (pathname.startsWith("/appen/")) return "shown"
  return "elsewhere"
}
