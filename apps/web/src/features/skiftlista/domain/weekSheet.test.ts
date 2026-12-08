import { describe, expect, it } from "vitest"

import type { BoardShift, BoardWeek, PoolMember } from "./types"
import { weekSheet } from "./weekSheet"
import { excelDate } from "./xlsx"

type Holder = {
  id: number
  name: string
  absent?: boolean
  arrives?: string
}

// Oslo is UTC+1 in December.
function shift(
  id: number,
  title: string,
  day: string,
  [from, to]: [string, string],
  places: {
    kind: BoardShift["places"][number]["place_kind"]
    holders: Holder[]
  }[],
): BoardShift {
  const utc = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number)
    return `${day}T${String(h - 1).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`
  }
  return {
    shift_id: id,
    group_id: 7,
    title,
    title_en: null,
    venue: "Stjernesalen",
    starts_at: utc(from),
    ends_at: utc(to),
    cancelled: false,
    places: places.map((place, i) => ({
      place_id: id * 10 + i,
      place_kind: place.kind,
      position: i + 1,
      placements: place.holders.map(h => ({
        placement_id: h.id * 1000 + id,
        place_id: id * 10 + i,
        volunteer_id: h.id,
        name: h.name,
        arrives_at: h.arrives ? utc(h.arrives) : null,
        leaves_at: null,
        absent: h.absent ?? false,
        absence_message: null,
        wish: null,
        warnings: [],
      })),
    })),
    requested_by: [],
    wish_counts: { want: 0, can: 0, cannot: 0, unanswered: 0 },
    warnings: [],
  }
}

function member(
  id: number,
  qualifications: PoolMember["qualifications"],
  extra: Partial<PoolMember> = {},
): PoolMember {
  return {
    work_bars: null,
    volunteer_id: id,
    name: `Person ${id}`,
    member_of: 7,
    qualifications,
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
    ...extra,
  }
}

const WEEK: BoardWeek = {
  group_id: 7,
  week_start: "2026-12-14",
  state: "published",
  version: 1,
  changed_after_publish_at: null,
  shifts: [
    shift(
      1,
      "Dagskift",
      "2026-12-14",
      ["11:30", "17:00"],
      [
        { kind: "skiftleder", holders: [{ id: 1, name: "Leder A" }] },
        { kind: "skjenker", holders: [{ id: 2, name: "Ny B" }] },
        { kind: "skjenker", holders: [] },
      ],
    ),
    shift(
      2,
      "Kveldsskift",
      "2026-12-14",
      ["16:30", "22:00"],
      [
        { kind: "skiftleder", holders: [] },
        {
          kind: "skjenker",
          holders: [{ id: 3, name: "Sen C", arrives: "17:30" }],
        },
      ],
    ),
    shift(
      3,
      "Dagskift",
      "2026-12-15",
      ["11:30", "17:00"],
      [
        { kind: "skiftleder", holders: [{ id: 4, name: "Leder D" }] },
        {
          kind: "skjenker",
          holders: [
            { id: 5, name: "Syk E", absent: true },
            { id: 6, name: "Prøve F" },
          ],
        },
      ],
    ),
  ],
}

const POOL = [
  member(
    1,
    { skiftleder: "approved", skjenker: "approved" },
    { trains: ["skjenker"] },
  ),
  member(2, { skjenker: "in_training" }),
  member(3, { skjenker: "approved" }),
  member(4, { skiftleder: "approved" }),
  member(5, { skjenker: "approved" }),
  member(6, {}, { trial: { ends_on: "2027-01-31", has_trial_shift: true } }),
]

const LABELS = {
  week: "Uke",
  weekday: (day: string) => `dag ${day.slice(8)}`,
  absent: "fravær",
  trial: "prøveskift",
  training: "opplæring",
  cancelled: "avlyst",
}

const values = (row: ReturnType<typeof weekSheet>["rows"][number]) =>
  row.map(cell => (cell === null ? null : cell.value))

describe("weekSheet", () => {
  const sheet = weekSheet(WEEK, POOL, LABELS)

  it("starts with the week, the weekdays and the dates", () => {
    expect(sheet.name).toBe("Uke 51")
    expect(sheet.widths).toEqual([21.5, 24, 24, 24, 24, 24])
    expect(values(sheet.rows[0])).toEqual([
      "Uke 51",
      "dag 14",
      "dag 15",
      "dag 16",
      "dag 17",
      "dag 18",
    ])
    expect(sheet.rows[1][1]).toEqual({
      value: excelDate("2026-12-14"),
      style: "date",
    })
  })

  it("puts a time row over each shift and the skiftleder first, in bold", () => {
    expect(values(sheet.rows[2])).toEqual([
      "Dagskift",
      "11:30-17:00",
      "11:30-17:00",
      "",
      "",
      "",
    ])
    expect(sheet.rows[3][1]).toEqual({ value: "Leder A", style: "leader" })
    expect(sheet.rows[3][2]).toEqual({ value: "Leder D", style: "leader" })
  })

  it("lines up the places and notes training, absence and own times", () => {
    expect(values(sheet.rows[4]).slice(1, 3)).toEqual([
      "Ny B (opplæring)",
      "Syk E (fravær)",
    ])
    // Two people on one place get a line each; a free place stays empty.
    expect(values(sheet.rows[5]).slice(1, 3)).toEqual([
      "",
      "Prøve F (prøveskift)",
    ])
    expect(sheet.rows[6][1]).toEqual({ value: "", style: "name" })
    expect(sheet.rows[6][2]).toBeNull()
    expect(values(sheet.rows[7]).slice(0, 3)).toEqual([
      "Kveldsskift",
      "16:30-22:00",
      "",
    ])
    expect(sheet.rows[8][1]).toEqual({ value: "", style: "leader" })
    expect(values(sheet.rows[9]).slice(1, 2)).toEqual(["Sen C (17:30-22:00)"])
    expect(sheet.rows).toHaveLength(10)
  })
})
