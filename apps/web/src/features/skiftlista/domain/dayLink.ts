// A leader's link to one bar's free places on one day. The link goes to a page on this
// site, since Slack only makes https links clickable, and that page opens the app.

export type DayLink = { groupId: number; day: string }

// The app's own URL scheme, set in the app's app.json.
export const APP_LINK_BASE = "internbeviskvarteret://"

export function dayLinkPath(link: DayLink): string {
  return `/appen/skift?bar=${link.groupId}&dag=${link.day}`
}

// The bar and day from the page's query, or null when either is missing or not valid.
export function parseDayLink(
  bar: string | undefined,
  day: string | undefined,
): DayLink | null {
  if (!bar || !day) return null
  if (!/^[1-9]\d{0,9}$/.test(bar) || !/^\d{4}-\d{2}-\d{2}$/.test(day))
    return null
  // Rejects dates that do not exist, such as 2026-02-30.
  const date = new Date(`${day}T12:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day)
    return null
  return { groupId: Number(bar), day }
}

// Where the app opens: the Skift tab on Ledige, showing the bar's free places that day.
export function appDayLink(
  link: DayLink,
  base: string = APP_LINK_BASE,
): string {
  return `${base}skift?tab=open&bar=${link.groupId}&dag=${link.day}`
}
