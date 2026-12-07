import { describe, expect, it } from "vitest"

import { appDayLink, dayLinkPath, parseDayLink } from "./dayLink"

describe("day link", () => {
  const link = { groupId: 7, day: "2026-12-08" }

  it("goes to the page on this site, which opens the app on Ledige", () => {
    expect(dayLinkPath(link)).toBe("/appen/skift?bar=7&dag=2026-12-08")
    expect(appDayLink(link)).toBe(
      "internbeviskvarteret://skift?tab=open&bar=7&dag=2026-12-08",
    )
    expect(appDayLink(link, "exp://192.168.1.2:8081/--/")).toBe(
      "exp://192.168.1.2:8081/--/skift?tab=open&bar=7&dag=2026-12-08",
    )
  })

  it("reads the bar and day and turns down anything else", () => {
    expect(parseDayLink("7", "2026-12-08")).toEqual(link)
    expect(parseDayLink("7", "2026-02-30")).toBeNull()
    expect(parseDayLink("7", "08.12.2026")).toBeNull()
    expect(parseDayLink("0", "2026-12-08")).toBeNull()
    expect(parseDayLink("7&x=1", "2026-12-08")).toBeNull()
    expect(parseDayLink(undefined, "2026-12-08")).toBeNull()
  })
})
