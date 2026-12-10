import { describe, expect, it } from "vitest"

import {
  absentOn,
  buildGrid,
  chooseGroup,
  dayAnswer,
  dayMark,
  filterPool,
  firstPhoneDay,
  isoWeekNumber,
  localizeTitles,
  mergeCourseWarnings,
  needsTrainingShift,
  osloInstant,
  otherOptions,
  otherWantDays,
  parseWeek,
  placeFit,
  placementHas,
  placeSlots,
  rankByDay,
  rankPool,
  shiftHas,
  shiftStatus,
  summarize,
  timeOnShift,
  trainingRoles,
  weekDays,
  weekStart,
} from "./board"
import type { BoardShift, BoardWeek, PoolMember } from "./types"

function shift(
  id: number,
  title: string,
  startsAt: string,
  holders: string[][],
  warnings: BoardShift["warnings"] = [],
): BoardShift {
  return {
    shift_id: id,
    group_id: 7,
    title,
    title_en: null,
    venue: "Stjernesalen",
    starts_at: startsAt,
    ends_at: startsAt,
    cancelled: false,
    places: holders.map((names, i) => ({
      place_id: id * 10 + i,
      place_kind: i === 0 ? "skiftleder" : "skjenker",
      position: i + 1,
      placements: names.map((name, j) => ({
        placement_id: id * 100 + i * 10 + j,
        place_id: id * 10 + i,
        volunteer_id: j,
        name,
        arrives_at: null,
        leaves_at: null,
        absent: name.endsWith("(syk)"),
        absence_message: null,
        wish: null,
        warnings: [],
      })),
    })),
    requested_by: [],
    wish_counts: { want: 0, can: 0, cannot: 0, unanswered: 0 },
    warnings,
  }
}

const WEEK: BoardWeek = {
  group_id: 7,
  week_start: "2026-12-14",
  state: "draft",
  version: 3,
  changed_after_publish_at: null,
  shifts: [
    shift(2, "Kveldsskift", "2026-12-14T15:30:00Z", [["Ronja F."], []]),
    shift(1, "Dagskift", "2026-12-14T10:30:00Z", [["Clara S."], ["Tuva D."]]),
    shift(
      3,
      "Dagskift",
      "2026-12-15T10:30:00Z",
      [["Quint N."], ["Eira H. (syk)"]],
      [
        {
          code: "shift_uncovered",
          severity: "problem",
          data: { reason: "no_skiftleder" },
        },
      ],
    ),
  ],
}

function member(name: string, patch: Partial<PoolMember> = {}): PoolMember {
  return {
    work_bars: null,
    volunteer_id: name.length,
    name,
    member_of: 7,
    qualifications: { skjenker: "approved" },
    shifts_this_week: 0,
    shifts_this_month: 0,
    answer_status: "done",
    wishes: {},
    week_off: false,
    week_note: null,
    trial: null,
    trains: [],
    training: [],
    missing_courses: [],
    ...patch,
  }
}

describe("weeks", () => {
  it("finds the Monday and the ISO week number", () => {
    expect(weekStart("2026-12-17")).toBe("2026-12-14")
    expect(weekStart("2026-12-14")).toBe("2026-12-14")
    expect(isoWeekNumber("2026-12-14")).toBe(51)
    expect(isoWeekNumber("2027-01-04")).toBe(1)
    expect(isoWeekNumber("2026-12-28")).toBe(53)
  })

  it("reads the week from the search param, or uses this week", () => {
    expect(parseWeek("2026-12-17", "2026-12-06")).toBe("2026-12-14")
    expect(parseWeek("nonsense", "2026-12-06")).toBe("2026-11-30")
    expect(parseWeek(undefined, "2026-12-06")).toBe("2026-11-30")
  })
})

describe("buildGrid", () => {
  it("puts shift titles in order of the time of day and leaves out an empty weekend", () => {
    const grid = buildGrid(WEEK)
    expect(grid.days).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
    ])
    expect(grid.rows.map(r => r.title)).toEqual(["Dagskift", "Kveldsskift"])
    expect(grid.rows[0].cells[1].map(s => s.shift_id)).toEqual([3])
  })
})

describe("buildGrid rows by time", () => {
  it("puts evening shifts in the evening row whatever they are called", () => {
    const week: BoardWeek = {
      ...WEEK,
      shifts: [
        shift(1, "Dagskift", "2026-12-14T10:30:00Z", [[]]),
        shift(2, "Kveldsskift", "2026-12-14T15:30:00Z", [[]]),
        shift(3, "Dagskift", "2026-12-15T10:30:00Z", [[]]),
        shift(4, "Kveld med quiz", "2026-12-15T15:30:00Z", [[]]),
        shift(5, "Kveldsskift", "2026-12-16T15:30:00Z", [[]]),
      ],
    }
    const grid = buildGrid(week)
    expect(grid.rows.map(r => r.title)).toEqual(["Dagskift", "Kveldsskift"])
    expect(grid.rows[1].cells[1].map(s => s.shift_id)).toEqual([4])
    // A day with only an evening shift has it in the evening row.
    expect(grid.rows[0].cells[2]).toEqual([])
    expect(grid.rows[1].cells[2].map(s => s.shift_id)).toEqual([5])
  })

  it("keeps start times within two hours in one row, like the pub at 19:30 and 20:30", () => {
    const week: BoardWeek = {
      ...WEEK,
      shifts: [
        shift(1, "Pub", "2026-12-17T18:30:00Z", [[]]),
        shift(2, "Pub", "2026-12-18T19:30:00Z", [[]]),
      ],
    }
    const grid = buildGrid(week)
    expect(grid.rows).toHaveLength(1)
    expect(grid.rows[0].title).toBe("Pub")
  })
})

describe("buildGrid lines", () => {
  it("lines up the skiftleder and each skjenker across the days", () => {
    const week: BoardWeek = {
      ...WEEK,
      shifts: [
        shift(1, "Pub", "2026-12-14T18:30:00Z", [["A"], ["B"]]),
        shift(2, "Pub", "2026-12-15T18:30:00Z", [[], [], []]),
      ],
    }
    const grid = buildGrid(week)
    expect(grid.rows[0].slots).toEqual([
      "skiftleder#0",
      "skjenker#0",
      "skjenker#1",
    ])
    expect(placeSlots(week.shifts[1])).toEqual([
      "skiftleder#0",
      "skjenker#0",
      "skjenker#1",
    ])
  })

  it("stacks as before when a day has two shifts in one row", () => {
    const week: BoardWeek = {
      ...WEEK,
      shifts: [
        shift(1, "Pub", "2026-12-14T18:30:00Z", [[]]),
        shift(2, "Pub", "2026-12-14T19:30:00Z", [[]]),
      ],
    }
    expect(buildGrid(week).rows[0].slots).toBeNull()
  })
})

describe("summarize", () => {
  it("counts problems, free places, answers and people on trial without a shift", () => {
    const pool = [
      member("Kari"),
      member("Nora", {
        answer_status: "not_answered",
        trial: { ends_on: "2026-12-25", has_trial_shift: false },
      }),
      member("Ylva", {
        member_of: 9,
        trial: { ends_on: "2026-12-25", has_trial_shift: false },
      }),
    ]
    const summary = summarize(WEEK, pool)
    expect(summary.problems).toBe(1)
    expect(summary.warnings).toBe(0)
    // The empty skjenker place and the place whose holder is off sick.
    expect(summary.free).toBe(2)
    expect(summary.answered).toBe(2)
    expect(summary.trialWithoutShift.map(m => m.name)).toEqual(["Nora"])
  })
})

describe("shiftStatus", () => {
  it("is full when every place has someone present", () => {
    expect(shiftStatus(WEEK.shifts[1])).toEqual({ state: "full" })
  })

  it("counts the missing places by kind, absent holders included", () => {
    expect(shiftStatus(WEEK.shifts[0])).toEqual({
      state: "missing",
      missing: [["skjenker", 1]],
    })
    expect(shiftStatus(WEEK.shifts[2])).toEqual({
      state: "missing",
      missing: [["skjenker", 1]],
    })
    const empty = shift(4, "Pub", "2026-12-16T18:00:00Z", [[], [], []])
    expect(shiftStatus(empty)).toEqual({
      state: "missing",
      missing: [
        ["skiftleder", 1],
        ["skjenker", 2],
      ],
    })
  })

  it("has no strip for a cancelled shift", () => {
    expect(shiftStatus({ ...WEEK.shifts[0], cancelled: true })).toEqual({
      state: "cancelled",
    })
  })
})

describe("dayMark", () => {
  it("is red when a shift that day misses someone, absent holders included", () => {
    expect(dayMark(WEEK.shifts, "2026-12-14")).toBe("missing")
    expect(dayMark(WEEK.shifts, "2026-12-15")).toBe("missing")
  })

  it("is full when every shift that day is full, and asking when someone asks", () => {
    const full = [WEEK.shifts[1]]
    expect(dayMark(full, "2026-12-14")).toBe("full")
    expect(
      dayMark([{ ...WEEK.shifts[1], requested_by: [5] }], "2026-12-14"),
    ).toBe("asking")
  })

  it("has no mark for a day without shifts, or with only cancelled ones", () => {
    expect(dayMark(WEEK.shifts, "2026-12-16")).toBe("none")
    expect(
      dayMark([{ ...WEEK.shifts[2], cancelled: true }], "2026-12-15"),
    ).toBe("none")
  })
})

describe("the phone's week strip", () => {
  it("has the seven days of the week", () => {
    expect(weekDays("2026-12-14")).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ])
  })

  it("opens on today in this week, else on the first day", () => {
    const days = weekDays("2026-12-14")
    expect(firstPhoneDay(days, "2026-12-17")).toBe("2026-12-17")
    expect(firstPhoneDay(days, "2026-12-08")).toBe("2026-12-14")
  })
})

describe("absentOn", () => {
  it("names the absent holders of a place", () => {
    expect(absentOn(WEEK.shifts[2].places[1])).toEqual(["Eira H. (syk)"])
    expect(absentOn(WEEK.shifts[2].places[0])).toEqual([])
  })
})

describe("shiftHas", () => {
  it("finds the shifts a counter counts", () => {
    const [evening, day, uncovered] = WEEK.shifts
    expect(shiftHas(uncovered, "problems")).toBe(true)
    expect(shiftHas(day, "problems")).toBe(false)
    expect(shiftHas(uncovered, "warnings")).toBe(false)
    // An empty place and a place whose holder is off sick are both free.
    expect(shiftHas(evening, "free")).toBe(true)
    expect(shiftHas(uncovered, "free")).toBe(true)
    expect(shiftHas(day, "free")).toBe(false)
    expect(shiftHas({ ...evening, cancelled: true }, "free")).toBe(false)
  })

  it("points at the person whose placement carries the warning", () => {
    const course = {
      code: "prerequisite_overridden",
      severity: "warning" as const,
      data: { course_id: 1 },
    }
    const [, day] = WEEK.shifts
    const [clara, tuva] = day.places.map(place => place.placements[0])
    const flagged = { ...tuva, warnings: [course] }
    expect(placementHas(flagged, "warnings")).toBe(true)
    expect(placementHas(flagged, "problems")).toBe(false)
    expect(placementHas(clara, "warnings")).toBe(false)
    expect(
      shiftHas(
        {
          ...day,
          places: [day.places[0], { ...day.places[1], placements: [flagged] }],
        },
        "warnings",
      ),
    ).toBe(true)
  })
})

describe("filterPool", () => {
  it("applies every chosen filter and the search", () => {
    const pool = [
      member("Kari", { shifts_this_week: 1 }),
      member("Even", { qualifications: { skiftleder: "approved" } }),
      member("Nora", {
        trial: { ends_on: "2026-12-25", has_trial_shift: false },
      }),
    ]
    expect(filterPool(pool, ["noShift"], "").map(m => m.name)).toEqual([
      "Even",
      "Nora",
    ])
    expect(
      filterPool(pool, ["noShift", "skiftleder"], "").map(m => m.name),
    ).toEqual(["Even"])
    expect(filterPool(pool, ["trial"], "").map(m => m.name)).toEqual(["Nora"])
    expect(filterPool(pool, [], "ev").map(m => m.name)).toEqual(["Even"])
  })
})

describe("trainingRoles", () => {
  it("marks the trainee and the skiftleder-trener on an ordinary place", () => {
    const training = shift(9, "Kveldsskift", "2026-12-14T15:30:00Z", [
      ["Kari"],
      ["Even"],
    ])
    const kari = { ...training.places[0].placements[0], volunteer_id: 1 }
    const even = { ...training.places[1].placements[0], volunteer_id: 2 }
    training.places[0].placements = [kari]
    training.places[1].placements = [even]
    const pool = new Map([
      [
        kari.volunteer_id,
        member("Kari", {
          volunteer_id: kari.volunteer_id,
          qualifications: { skiftleder: "in_training" },
        }),
      ],
      [
        even.volunteer_id,
        member("Even", {
          volunteer_id: even.volunteer_id,
          qualifications: { skiftleder: "approved" },
          trains: ["skiftleder", "skjenker"],
        }),
      ],
    ])
    const roles = trainingRoles(training, pool)
    expect(roles.get(kari.placement_id)).toBe("trainee")
    expect(roles.get(even.placement_id)).toBe("skiftlederTrainer")
  })

  it("marks whoever trains a new member, and nobody when no one does", () => {
    const shiftWithNew = shift(8, "Dagskift", "2026-12-14T10:30:00Z", [
      ["Even"],
      ["Nora"],
    ])
    const even = { ...shiftWithNew.places[0].placements[0], volunteer_id: 3 }
    const nora = { ...shiftWithNew.places[1].placements[0], volunteer_id: 4 }
    shiftWithNew.places[0].placements = [even]
    shiftWithNew.places[1].placements = [nora]
    const pool = new Map([
      [
        even.volunteer_id,
        member("Even", {
          volunteer_id: even.volunteer_id,
          trains: ["skjenker"],
        }),
      ],
      [
        nora.volunteer_id,
        member("Nora", {
          volunteer_id: nora.volunteer_id,
          qualifications: { skjenker: "in_training" },
        }),
      ],
    ])
    expect(trainingRoles(shiftWithNew, pool).get(even.placement_id)).toBe(
      "trainer",
    )
    pool.set(
      even.volunteer_id,
      member("Even", { volunteer_id: even.volunteer_id, trains: [] }),
    )
    expect(trainingRoles(shiftWithNew, pool).has(even.placement_id)).toBe(false)
  })
})

describe("rankPool", () => {
  const names = (pool: PoolMember[]) => pool.map(m => m.name)

  it("puts trial and training people without a shift first when no place is chosen", () => {
    const pool = [
      member("Anna", { shifts_this_week: 1 }),
      member("Berit"),
      member("Nora", {
        trial: { ends_on: "2026-12-25", has_trial_shift: false },
      }),
      member("Sara", { qualifications: { skjenker: "in_training" } }),
    ]
    expect(names(rankPool(pool, null, 7))).toEqual([
      "Nora",
      "Sara",
      "Berit",
      "Anna",
    ])
    const fromElsewhere = member("Hedda", {
      member_of: 9,
      qualifications: { skjenker: "in_training" },
    })
    expect(names(rankPool([fromElsewhere, ...pool], null, 7)).at(-1)).toBe(
      "Hedda",
    )
  })

  it("ranks by the answer for the chosen shift, the qualified first", () => {
    const pool = [
      member("Anna", { wishes: { "21": "can" } }),
      member("Berit", { wishes: { "21": "want" }, shifts_this_week: 1 }),
      member("Cato", { wishes: { "21": "want" } }),
      member("Dina", { wishes: { "21": "cannot" } }),
      member("Even", { wishes: {} }),
      member("Fride", { wishes: { "21": "want" }, qualifications: {} }),
    ]
    const context = {
      shiftId: 21,
      kind: "skjenker" as const,
      trainedOnShift: [],
    }
    expect(names(rankPool(pool, context, 7))).toEqual([
      "Cato",
      "Berit",
      "Anna",
      "Even",
      "Dina",
      "Fride",
    ])
  })

  it("puts those already on the shift last, also when absent", () => {
    const pool = [
      member("Anna", { wishes: { "21": "can" } }),
      member("Bo", { wishes: { "21": "want" } }),
    ]
    const context = {
      shiftId: 21,
      kind: "skjenker" as const,
      trainedOnShift: [],
      onShift: [member("Bo").volunteer_id],
    }
    expect(names(rankPool(pool, context, 7))).toEqual(["Anna", "Bo"])
  })

  it("puts a trainee first only when someone on the shift trains them", () => {
    const pool = [
      member("Kari", { wishes: { "21": "want" } }),
      member("Nina", {
        wishes: { "21": "want" },
        qualifications: { skjenker: "in_training" },
      }),
    ]
    const without = {
      shiftId: 21,
      kind: "skjenker" as const,
      trainedOnShift: [],
    }
    expect(names(rankPool(pool, without, 7))).toEqual(["Kari", "Nina"])
    const withTrainer = { ...without, trainedOnShift: ["skjenker"] }
    expect(names(rankPool(pool, withTrainer, 7))).toEqual(["Nina", "Kari"])
  })
})

describe("needsTrainingShift", () => {
  it("keeps trial and training people without a shift at the top", () => {
    expect(
      needsTrainingShift(
        member("Nora", {
          trial: { ends_on: "2026-12-25", has_trial_shift: false },
        }),
        7,
      ),
    ).toBe(true)
    expect(
      needsTrainingShift(
        member("Nora", {
          trial: { ends_on: "2026-12-25", has_trial_shift: true },
        }),
        7,
      ),
    ).toBe(false)
    expect(
      needsTrainingShift(
        member("Sara", { qualifications: { skjenker: "in_training" } }),
        7,
      ),
    ).toBe(true)
    expect(
      needsTrainingShift(
        member("Sara", {
          qualifications: { skjenker: "in_training" },
          shifts_this_week: 1,
        }),
        7,
      ),
    ).toBe(false)
    expect(needsTrainingShift(member("Kari"), 7)).toBe(false)
  })

  it("leaves people from other bars to their own bar", () => {
    expect(
      needsTrainingShift(
        member("Hedda", {
          member_of: 9,
          qualifications: { skjenker: "in_training" },
        }),
        7,
      ),
    ).toBe(false)
    expect(
      needsTrainingShift(
        member("Ylva", {
          member_of: 9,
          trial: { ends_on: "2026-12-25", has_trial_shift: false },
        }),
        7,
      ),
    ).toBe(false)
  })
})

describe("rankPool and the bar's own people", () => {
  it("puts the bar's own people before people from other bars", () => {
    const pool = [
      member("Anna", { member_of: 9, wishes: { "21": "want" } }),
      member("Berit", { member_of: 7, wishes: { "21": "can" } }),
    ]
    expect(rankPool(pool, null, 7).map(m => m.name)).toEqual(["Berit", "Anna"])
    const context = {
      shiftId: 21,
      kind: "skjenker" as const,
      trainedOnShift: [],
    }
    expect(rankPool(pool, context, 7).map(m => m.name)).toEqual([
      "Berit",
      "Anna",
    ])
  })
})

describe("placeFit", () => {
  const day = shift(21, "Dagskift", "2026-12-14T10:30:00Z", [
    [],
    ["Sara H. (syk)"],
  ])
  const [skiftlederPlace, skjenkerPlace] = day.places

  it("is good for someone who wants it and may take the place", () => {
    const kari = member("Kari", { wishes: { "21": "want" } })
    expect(placeFit(kari, day, skjenkerPlace)).toEqual({
      answer: "want",
      notes: [],
      tone: "good",
      replaces: "Sara H. (syk)",
      missingCourses: [],
    })
  })

  it("is poor when they said cannot, have the week off, or lack the qualification", () => {
    const kari = member("Kari", { wishes: { "21": "cannot" } })
    expect(placeFit(kari, day, skjenkerPlace).notes).toEqual(["cannot"])
    expect(placeFit(kari, day, skiftlederPlace).notes).toEqual([
      "cannot",
      "onlySkiftleder",
    ])
    const off = member("Ola", { week_off: true, wishes: { "21": "want" } })
    expect(placeFit(off, day, skjenkerPlace)).toMatchObject({
      answer: null,
      notes: ["weekOff"],
      tone: "poor",
    })
  })

  it("lets someone on trial take an ordinary place but not the skiftleder place", () => {
    const nora = member("Nora", {
      qualifications: {},
      trial: { ends_on: "2026-12-25", has_trial_shift: false },
    })
    expect(placeFit(nora, day, skjenkerPlace).tone).toBe("ok")
    expect(placeFit(nora, day, skiftlederPlace).notes).toEqual([
      "onlySkiftleder",
    ])
  })
})

describe("placeFit and courses", () => {
  const day = shift(21, "Dagskift", "2026-12-14T10:30:00Z", [[], []])
  const skjenkerPlace = day.places[1]

  it("says which course is missing; the leader confirms it when placing", () => {
    const missing = member("Eira", {
      wishes: { "21": "want" },
      missing_courses: [{ course_id: 1, name: "Brannkurs" }],
    })
    expect(placeFit(missing, day, skjenkerPlace)).toMatchObject({
      tone: "ok",
      missingCourses: ["Brannkurs"],
    })
  })
})

describe("rankByDay", () => {
  it("takes the best answer across the day's shifts", () => {
    const both = member("Ada", { wishes: { "1": "cannot", "2": "want" } })
    expect(dayAnswer(both, [1, 2])).toBe("want")
    expect(dayAnswer(both, [1])).toBe("cannot")
    expect(dayAnswer(both, [3])).toBeNull()
  })

  it("puts own people first, then want, can, no answer, cannot and week off", () => {
    const pool = [
      member("Off", { week_off: true, wishes: { "1": "want" } }),
      member("Cannot", { wishes: { "1": "cannot" } }),
      member("Silent"),
      member("Can", { wishes: { "2": "can" } }),
      member("Other bar", { member_of: 9, wishes: { "1": "want" } }),
      member("Want", { wishes: { "1": "want" } }),
    ]
    expect(rankByDay(pool, [1, 2], 7).map(m => m.name)).toEqual([
      "Want",
      "Can",
      "Silent",
      "Cannot",
      "Off",
      "Other bar",
    ])
  })
})

describe("the whole week in the pool", () => {
  // WEEK has shift 1 and 2 on Monday 14th and shift 3 on Tuesday 15th.
  const weekIds = [1, 2, 3]
  const onlyMonday = member("Ada", { wishes: { "1": "want" } })
  const alsoTuesday = member("Bo", { wishes: { "1": "want", "3": "want" } })

  it("counts the other shifts someone wants or can take", () => {
    expect(otherOptions(onlyMonday, weekIds, [1])).toBe(0)
    expect(otherOptions(alsoTuesday, weekIds, [1])).toBe(1)
    expect(otherWantDays(alsoTuesday, WEEK.shifts, [1])).toEqual(["2026-12-15"])
    // Another shift the same day is not another day.
    const bothMonday = member("Cy", { wishes: { "1": "want", "2": "want" } })
    expect(otherWantDays(bothMonday, WEEK.shifts, [1])).toEqual([])
    expect(otherWantDays(onlyMonday, WEEK.shifts, [1])).toEqual([])
  })

  it("puts whoever can only this shift first, and the engine's choice before all", () => {
    const context = {
      shiftId: 1,
      kind: "skjenker" as const,
      trainedOnShift: [],
      weekShiftIds: weekIds,
    }
    expect(
      rankPool([alsoTuesday, onlyMonday], context, 7).map(m => m.name),
    ).toEqual(["Ada", "Bo"])
    expect(
      rankPool([onlyMonday, alsoTuesday], { ...context, suggested: 2 }, 7).map(
        m => m.name,
      ),
    ).toEqual(["Bo", "Ada"])
  })

  it("puts whoever asked for the shift after publishing first", () => {
    const context = {
      shiftId: 1,
      kind: "skjenker" as const,
      trainedOnShift: [],
      weekShiftIds: weekIds,
      suggested: 3,
      requested: [2],
    }
    expect(
      rankPool([onlyMonday, alsoTuesday], context, 7).map(m => m.name),
    ).toEqual(["Bo", "Ada"])
  })

  it("does the same for a chosen day", () => {
    expect(
      rankByDay([alsoTuesday, onlyMonday], [1, 2], 7, weekIds).map(m => m.name),
    ).toEqual(["Ada", "Bo"])
  })
})

describe("mergeCourseWarnings", () => {
  it("gives one course warning per person, with every course", () => {
    const course = (id: number) => ({
      code: "prerequisite_overridden",
      severity: "problem" as const,
      data: { place_id: 1, volunteer_id: 9, course_id: id },
    })
    const alone = {
      code: "multiple_shifts_in_week",
      severity: "warning" as const,
      data: {},
    }
    const merged = mergeCourseWarnings([course(1), alone, course(2)])
    expect(merged.map(w => w.code)).toEqual([
      "prerequisite_overridden",
      "multiple_shifts_in_week",
    ])
    expect(merged[0].data.course_ids).toEqual([1, 2])
    expect(mergeCourseWarnings([alone])).toEqual([alone])
  })
})

describe("clock times on a shift", () => {
  it("turns Oslo time into an instant, in winter and summer", () => {
    expect(osloInstant("2027-01-15", "20:00")).toBe("2027-01-15T19:00:00.000Z")
    expect(osloInstant("2027-06-15", "20:00")).toBe("2027-06-15T18:00:00.000Z")
  })

  it("puts a time before the start after midnight", () => {
    const evening = { starts_at: "2027-01-15T19:00:00Z" }
    expect(timeOnShift(evening, "21:00")).toBe("2027-01-15T20:00:00.000Z")
    expect(timeOnShift(evening, "01:00")).toBe("2027-01-16T00:00:00.000Z")
    expect(timeOnShift(evening, "")).toBeNull()
  })
})

describe("chooseGroup", () => {
  const groups = [
    { group_id: 9, name: "Grøndahls", own: false },
    { group_id: 7, name: "Stjernesalen", own: true },
    { group_id: 10, name: "Halvtimen", own: false },
  ]
  it("opens on the asked bar, else the own bar, else the last used, else the first", () => {
    expect(chooseGroup(groups, 10, 9).group_id).toBe(10)
    expect(chooseGroup(groups, null, 9).group_id).toBe(7)
    const notOwn = groups.map(g => ({ ...g, own: false }))
    expect(chooseGroup(notOwn, null, 10).group_id).toBe(10)
    expect(chooseGroup(notOwn, null, null).group_id).toBe(9)
  })
})

describe("localizeTitles", () => {
  const week = {
    shifts: [
      { shift_id: 1, title: "Kveldsskift", title_en: "Evening shift" },
      { shift_id: 2, title: "Pub", title_en: null },
    ],
  } as unknown as BoardWeek

  it("uses the English title on an English page, else the title", () => {
    expect(localizeTitles(week, "en").shifts.map(s => s.title)).toEqual([
      "Evening shift",
      "Pub",
    ])
  })

  it("keeps the titles on a Norwegian page", () => {
    expect(localizeTitles(week, "nb")).toBe(week)
  })
})

describe("summarize with people not expected to answer", () => {
  it("leaves them out of who should answer", () => {
    const pool = [
      member("Ada"),
      member("Bo", { answer_status: "not_answered" }),
      member("Cai", { answer_status: "not_expected", work_bars: [] }),
    ]
    const summary = summarize(WEEK, pool)
    expect([summary.answered, summary.poolSize]).toEqual([1, 2])
  })
})
