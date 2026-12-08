import { describe, expect, it } from "vitest"

import { DEMO_PERSONAL_PATHS, demoRoute } from "./skiftlista-demo"

describe("demoRoute", () => {
  it("passes Personal's Oversikt, admin pages and login through", () => {
    for (const path of [
      "/",
      "/login",
      "/login/app",
      "/groups",
      "/groups/3",
      "/volunteers/12/photo",
      "/admin-accounts",
      "/static/css/app.css",
    ]) {
      expect(demoRoute(path)).toBe("personal")
    }
    expect(demoRoute("/loginx")).toBe("elsewhere")
    expect(demoRoute("/groupsx")).toBe("elsewhere")
  })

  it("shows the leader page and the app's day link", () => {
    expect(demoRoute("/nb/skiftlista")).toBe("shown")
    expect(demoRoute("/en/skiftlista")).toBe("shown")
    expect(demoRoute("/skiftlista")).toBe("shown")
    expect(demoRoute("/nb/skiftlista/slik-virker-det")).toBe("shown")
    expect(demoRoute("/appen/skift")).toBe("shown")
  })

  it("sends the rest of the site, and what the demo hides, to the leader page", () => {
    for (const path of [
      "/nb",
      "/nb/arrangementer",
      "/en/grupper",
      "/skiftlistax",
      "/agent",
      "/spotify/now-playing",
      "/statistikk",
      "/apply",
    ]) {
      expect(demoRoute(path)).toBe("elsewhere")
    }
  })

  it("rewrites the same paths it passes through", () => {
    expect(DEMO_PERSONAL_PATHS).toContain("/")
    expect(DEMO_PERSONAL_PATHS).toContain("/groups")
    expect(DEMO_PERSONAL_PATHS).toContain("/groups/:path*")
  })
})
