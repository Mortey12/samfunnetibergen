import { describe, expect, it } from "vitest"

import { demoRoute } from "./skiftlista-demo"

describe("demoRoute", () => {
  it("passes Personal's login through", () => {
    expect(demoRoute("/login")).toBe("personal")
    expect(demoRoute("/login/demo")).toBe("personal")
    expect(demoRoute("/loginx")).toBe("elsewhere")
  })

  it("shows the leader page and the app's day link", () => {
    expect(demoRoute("/nb/skiftlista")).toBe("shown")
    expect(demoRoute("/en/skiftlista")).toBe("shown")
    expect(demoRoute("/skiftlista")).toBe("shown")
    expect(demoRoute("/nb/skiftlista/slik-virker-det")).toBe("shown")
    expect(demoRoute("/appen/skift")).toBe("shown")
  })

  it("sends the rest of the site to the leader page", () => {
    for (const path of [
      "/",
      "/nb",
      "/nb/arrangementer",
      "/en/grupper",
      "/skiftlistax",
    ]) {
      expect(demoRoute(path)).toBe("elsewhere")
    }
  })
})
