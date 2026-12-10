import type {
  BoardPlace,
  BoardPlacement,
  BoardShift,
  BoardWeek,
  PoolMember,
  ShiftWarning,
  WishAnswer,
} from "./types"

/**
 * Pure helpers for the leader board: weeks, the grid of shifts and the
 * counters at the top. No fetching and no React, so they are tested in
 * board.test.ts.
 */

const OSLO = "Europe/Oslo"

/** `YYYY-MM-DD` of a moment, in Oslo. */
export function osloDay(moment: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: OSLO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(moment))
}

/** `HH:MM` of a moment, in Oslo. */
export function osloTime(moment: string): string {
  return new Intl.DateTimeFormat("nb-NO", {
    timeZone: OSLO,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(moment))
}

function utcDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`)
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** The Monday of the week that `day` (`YYYY-MM-DD`) is in. */
export function weekStart(day: string): string {
  const date = utcDate(day)
  const weekday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - weekday)
  return isoDay(date)
}

export function addDays(day: string, days: number): string {
  const date = utcDate(day)
  date.setUTCDate(date.getUTCDate() + days)
  return isoDay(date)
}

/** The ISO week number, as on Norwegian calendars ("Uke 51"). */
export function isoWeekNumber(day: string): number {
  const date = utcDate(weekStart(day))
  date.setUTCDate(date.getUTCDate() + 3)
  const firstThursday = utcDate(`${date.getUTCFullYear()}-01-04`)
  firstThursday.setUTCDate(
    firstThursday.getUTCDate() - ((firstThursday.getUTCDay() + 6) % 7) + 3,
  )
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / 604800000)
}

/** A `YYYY-MM-DD` from the `uke` search param, or the current week. */
export function parseWeek(value: string | string[] | undefined, today: string) {
  const raw = Array.isArray(value) ? value[0] : value
  return weekStart(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today)
}

export type BoardGrid = {
  days: string[]
  rows: { title: string; cells: BoardShift[][]; slots: string[] | null }[]
}

/** Start times this close together (minutes) share a row, like 19:30 and 20:30. */
const ROW_GAP_MINUTES = 120

function minutesOfDay(moment: string): number {
  const [hours, minutes] = osloTime(moment).split(":").map(Number)
  return hours * 60 + minutes
}

/**
 * Shifts as a grid: the week's days across, and rows by time of day, never by
 * name. Start times are sorted, and a start more than two hours after the
 * previous one begins a new row, so a day shift at 11:30 and an evening shift
 * at 16:30 get a row each, whatever they are called. A row is labelled with
 * the name most of its shifts have; a shift with another name shows its own.
 * Saturday and Sunday are left out when the week has no shifts on them.
 */
export function buildGrid(week: BoardWeek): BoardGrid {
  const allDays = Array.from({ length: 7 }, (_, i) =>
    addDays(week.week_start, i),
  )
  const used = new Set(week.shifts.map(s => osloDay(s.starts_at)))
  const days = allDays.filter((day, i) => i < 5 || used.has(day))
  const starts = [
    ...new Set(week.shifts.map(s => minutesOfDay(s.starts_at))),
  ].sort((a, b) => a - b)
  const rowOf = new Map<number, number>()
  let row = -1
  let previous = Number.NEGATIVE_INFINITY
  for (const start of starts) {
    if (start - previous > ROW_GAP_MINUTES) row += 1
    rowOf.set(start, row)
    previous = start
  }
  return {
    days,
    rows: Array.from({ length: row + 1 }, (_, index) => {
      const cells = days.map(day =>
        week.shifts
          .filter(
            s =>
              osloDay(s.starts_at) === day &&
              rowOf.get(minutesOfDay(s.starts_at)) === index,
          )
          .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      )
      return { title: commonTitle(cells.flat()), cells, slots: rowSlots(cells) }
    }),
  }
}

/**
 * Each place's line in its row: the kind and its number among the shift's
 * places of that kind, like "skjenker#1" for the second skjenker.
 */
export function placeSlots(shift: BoardShift): string[] {
  const seen = new Map<string, number>()
  return shift.places.map(place => {
    const n = seen.get(place.place_kind) ?? 0
    seen.set(place.place_kind, n + 1)
    return `${place.place_kind}#${n}`
  })
}

/**
 * The lines of a row, so the skiftleder, the first skjenker and so on line up
 * across the days: every kind in the order it first appears, as many times as
 * the day with the most of it. Null when a day has two shifts in the row; they
 * are stacked as they are.
 */
export function rowSlots(cells: BoardShift[][]): string[] | null {
  if (cells.some(cell => cell.length > 1)) return null
  const most = new Map<string, number>()
  for (const shift of cells.flat()) {
    const counts = new Map<string, number>()
    for (const place of shift.places) {
      counts.set(place.place_kind, (counts.get(place.place_kind) ?? 0) + 1)
    }
    for (const [kind, count] of counts) {
      if (!most.has(kind) || (most.get(kind) ?? 0) < count) {
        most.set(kind, count)
      }
    }
  }
  return [...most].flatMap(([kind, count]) =>
    Array.from({ length: count }, (_, n) => `${kind}#${n}`),
  )
}

function commonTitle(shifts: BoardShift[]): string {
  const counts = new Map<string, number>()
  for (const shift of shifts) {
    counts.set(shift.title, (counts.get(shift.title) ?? 0) + 1)
  }
  let best = ""
  for (const [title, count] of counts) {
    if (count > (counts.get(best) ?? 0)) best = title
  }
  return best
}

/** A place nobody holds, apart from people who reported absence. */
export function isFree(place: BoardPlace): boolean {
  return place.placements.every(p => p.absent)
}

export type ShiftStatus =
  | { state: "cancelled" }
  | { state: "full" }
  | { state: "missing"; missing: [string, number][] }

/**
 * The strip at the top of a shift: full, or the places still missing by kind,
 * in the order the kinds first appear on the shift.
 */
export function shiftStatus(shift: BoardShift): ShiftStatus {
  if (shift.cancelled) return { state: "cancelled" }
  const missing = new Map<string, number>()
  for (const place of shift.places) {
    if (isFree(place)) {
      missing.set(place.place_kind, (missing.get(place.place_kind) ?? 0) + 1)
    }
  }
  return missing.size === 0
    ? { state: "full" }
    : { state: "missing", missing: [...missing] }
}

/** The mark under a day in the phone's week strip: the worst of its shifts. */
export type DayMark = "missing" | "asking" | "full" | "none"

export function dayMark(shifts: BoardShift[], day: string): DayMark {
  const open = shifts.filter(s => !s.cancelled && osloDay(s.starts_at) === day)
  if (open.length === 0) return "none"
  if (open.some(s => shiftStatus(s).state === "missing")) return "missing"
  if (open.some(s => s.requested_by.length > 0)) return "asking"
  return "full"
}

/** The seven days of the week that starts on ``weekStart``. */
export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
}

/** The day the phone view opens on: today if it is in the week, else the first day. */
export function firstPhoneDay(days: string[], today: string): string {
  return days.includes(today) ? today : days[0]
}

/** The people off sick or away on a place, whose place still needs filling. */
export function absentOn(place: BoardPlace): string[] {
  return place.placements.filter(p => p.absent).map(p => p.name)
}

function allWarnings(week: BoardWeek): ShiftWarning[] {
  return week.shifts.flatMap(shift => [
    ...shift.warnings,
    ...shift.places.flatMap(place =>
      place.placements.flatMap(p => mergeCourseWarnings(p.warnings)),
    ),
  ])
}

/**
 * One "Kurs overstyrt" per person, not one per course: the overridden courses
 * of a placement become one warning whose data lists them all (course_ids).
 */
export function mergeCourseWarnings(warnings: ShiftWarning[]): ShiftWarning[] {
  const courses = warnings.filter(w => w.code === "prerequisite_overridden")
  if (courses.length === 0) return warnings
  const merged: ShiftWarning = {
    ...courses[0],
    data: {
      ...courses[0].data,
      course_ids: courses.map(w => w.data.course_id),
    },
  }
  const result: ShiftWarning[] = []
  for (const w of warnings) {
    if (w.code !== "prerequisite_overridden") result.push(w)
    else if (w === courses[0]) result.push(merged)
  }
  return result
}

/** What a counter at the top of the board counts, so a click can point it out. */
export type BoardFocus = "problems" | "warnings" | "free"

const SEVERITY = { problems: "problem", warnings: "warning" } as const

/** Whether a warning is one the counter counts. */
export function warningCounts(
  warning: ShiftWarning,
  focus: BoardFocus,
): boolean {
  return focus !== "free" && warning.severity === SEVERITY[focus]
}

/** Whether a person's placement carries a warning the counter counts. */
export function placementHas(
  placement: BoardPlacement,
  focus: BoardFocus,
): boolean {
  return placement.warnings.some(w => warningCounts(w, focus))
}

/** Whether a shift has what the counter counts. */
export function shiftHas(shift: BoardShift, focus: BoardFocus): boolean {
  if (focus === "free") return !shift.cancelled && shift.places.some(isFree)
  return (
    shift.warnings.some(w => warningCounts(w, focus)) ||
    shift.places.some(place =>
      place.placements.some(p => placementHas(p, focus)),
    )
  )
}

export type BoardSummary = {
  problems: number
  warnings: number
  free: number
  answered: number
  poolSize: number
  trialWithoutShift: PoolMember[]
}

/** The counters at the top of the board. */
export function summarize(week: BoardWeek, pool: PoolMember[]): BoardSummary {
  const warnings = allWarnings(week)
  return {
    problems: warnings.filter(w => w.severity === "problem").length,
    warnings: warnings.filter(w => w.severity === "warning").length,
    free: week.shifts
      .filter(s => !s.cancelled)
      .flatMap(s => s.places)
      .filter(isFree).length,
    answered: pool.filter(m => m.answer_status === "done").length,
    // Only those expected to answer here.
    poolSize: pool.filter(m => m.answer_status !== "not_expected").length,
    // Only the bar's own: people on trial elsewhere get their shift there.
    trialWithoutShift: pool.filter(
      m => m.member_of === week.group_id && m.trial && !m.trial.has_trial_shift,
    ),
  }
}

const POOL_FILTERS = {
  noShift: member => member.shifts_this_week === 0,
  skiftleder: member => "skiftleder" in member.qualifications,
  notAnswered: member => member.answer_status === "not_answered",
  trial: member => member.trial !== null,
} satisfies Record<string, (member: PoolMember) => boolean>

export type PoolFilter = keyof typeof POOL_FILTERS

/** The pool narrowed by every chosen filter. */
export function filterPool(
  pool: PoolMember[],
  filters: PoolFilter[],
  search: string,
): PoolMember[] {
  const needle = search.trim().toLocaleLowerCase("nb")
  return pool.filter(
    member =>
      (!needle || member.name.toLocaleLowerCase("nb").includes(needle)) &&
      filters.every(filter => POOL_FILTERS[filter](member)),
  )
}

export type TrainingRole = "trainee" | "skiftlederTrainer" | "trainer"

/**
 * Who is in training and who trains on a shift, for the labels on the board.
 * Someone is in training when they are on trial or in training for the place
 * they hold. Someone else on the shift trains them when they take trainees for
 * that place kind; a skiftleder who trains a skiftleder in training is the
 * "skiftleder-trener", on an ordinary place.
 */
export function trainingRoles(
  shift: BoardShift,
  pool: Map<number, PoolMember>,
): Map<number, TrainingRole> {
  const roles = new Map<number, TrainingRole>()
  const holders: {
    placement: BoardPlacement
    kind: BoardPlace["place_kind"]
  }[] = shift.places.flatMap(place =>
    place.placements
      .filter(p => !p.absent)
      .map(placement => ({ placement, kind: place.place_kind })),
  )
  const traineeKinds = new Set<string>()
  for (const { placement, kind } of holders) {
    const member = pool.get(placement.volunteer_id)
    if (member?.trial || member?.qualifications[kind] === "in_training") {
      roles.set(placement.placement_id, "trainee")
      traineeKinds.add(kind)
    }
  }
  for (const { placement, kind } of holders) {
    if (roles.has(placement.placement_id)) continue
    const trains = pool.get(placement.volunteer_id)?.trains ?? []
    if (
      traineeKinds.has("skiftleder") &&
      kind !== "skiftleder" &&
      trains.includes("skiftleder")
    ) {
      roles.set(placement.placement_id, "skiftlederTrainer")
    } else if (trains.some(k => k !== "skiftleder" && traineeKinds.has(k))) {
      roles.set(placement.placement_id, "trainer")
    }
  }
  return roles
}

/** The chosen place, for ordering the pool by who fits it best. */
export type PoolContext = {
  shiftId: number
  kind: BoardPlace["place_kind"]
  // Place kinds someone already on the shift takes trainees for.
  trainedOnShift: string[]
  // Whom the engine suggests for this place, planning the whole week at once.
  suggested?: number | null
  // Who asked for the shift after the week was published.
  requested?: number[]
  // Every shift of the week, to count each person's other options.
  weekShiftIds?: number[]
  // Who is already on the shift, absent or not: they go last.
  onShift?: number[]
} | null

const ANSWER_RANK: Record<string, number> = { want: 0, can: 1, cannot: 3 }

function compareKeys(a: (number | string)[], b: (number | string)[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return 0
}

/**
 * The pool in a recommended order, never alphabetical first.
 *
 * The bar's own people always come before people from other bars, as the
 * overview says. With no place chosen: among the bar's own, people on trial
 * without a trial shift, then people in training without a shift this week;
 * then by shifts this week. With a place chosen: those who can take that kind of
 * place before those who cannot, then the bar's own, then want, can, no
 * answer, and cannot or a week off; within that, someone in
 * training for the kind first when someone on the shift trains them, then
 * whoever has the fewest other shifts they want or can take this week, then
 * fewer shifts this week and this month. Names break ties. Those who asked for
 * the shift after it was published come first of all, then the engine's choice
 * for the place: it has weighed the whole week, so the one who can only this
 * day gets it before the one who can other days too.
 */
export function rankPool(
  pool: PoolMember[],
  context: PoolContext,
  groupId: number,
): PoolMember[] {
  const key = (member: PoolMember): (number | string)[] => {
    if (!context) {
      const own = member.member_of === groupId
      return [
        own ? 0 : 1,
        own && member.trial && !member.trial.has_trial_shift ? 0 : 1,
        needsTrainingShift(member, groupId) ? 0 : 1,
        member.shifts_this_week,
        member.name.toLocaleLowerCase("nb"),
      ]
    }
    const onTrialHere = member.trial !== null && context.kind !== "skiftleder"
    const qualified =
      member.qualifications[context.kind] !== undefined || onTrialHere
    const trainee =
      member.qualifications[context.kind] === "in_training" || onTrialHere
    const answer = member.wishes[String(context.shiftId)]
    return [
      context.onShift?.includes(member.volunteer_id) ? 1 : 0,
      context.requested?.includes(member.volunteer_id) ? 0 : 1,
      member.volunteer_id === context.suggested ? 0 : 1,
      qualified ? 0 : 1,
      member.member_of === groupId ? 0 : 1,
      member.week_off ? 3 : (ANSWER_RANK[answer ?? ""] ?? 2),
      trainee && context.trainedOnShift.includes(context.kind) ? 0 : 1,
      otherOptions(member, context.weekShiftIds ?? [], [context.shiftId]),
      member.shifts_this_week,
      member.shifts_this_month,
      member.name.toLocaleLowerCase("nb"),
    ]
  }
  return [...pool].sort((a, b) => compareKeys(key(a), key(b)))
}

/**
 * How many other shifts of the week someone said they want or can take: the
 * fewer, the more this shift matters for them.
 */
export function otherOptions(
  member: PoolMember,
  weekShiftIds: number[],
  exclude: number[],
): number {
  if (member.week_off) return 0
  return weekShiftIds.filter(id => {
    if (exclude.includes(id)) return false
    const answer = member.wishes[String(id)]
    return answer === "want" || answer === "can"
  }).length
}

/**
 * The other days of the week someone wants to work, for "Vil også: tir, tor".
 * The days of the shifts in ``exclude`` are left out.
 */
export function otherWantDays(
  member: PoolMember,
  shifts: BoardShift[],
  exclude: number[],
): string[] {
  if (member.week_off) return []
  const excludedDays = new Set(
    shifts
      .filter(s => exclude.includes(s.shift_id))
      .map(s => osloDay(s.starts_at)),
  )
  const days = shifts
    .filter(
      s =>
        !s.cancelled &&
        !excludedDays.has(osloDay(s.starts_at)) &&
        member.wishes[String(s.shift_id)] === "want",
    )
    .map(s => osloDay(s.starts_at))
  return [...new Set(days)].sort()
}

/** The instant of an Oslo wall-clock time on a day, as an ISO string. */
export function osloInstant(day: string, hhmm: string): string {
  const [y, m, d] = day.split("-").map(Number)
  const [h, min] = hhmm.split(":").map(Number)
  const guess = Date.UTC(y, m - 1, d, h, min)
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(guess))
  const part = (type: string) =>
    Number(parts.find(p => p.type === type)?.value ?? 0)
  const shown = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
  )
  return new Date(guess - (shown - guess)).toISOString()
}

/**
 * A clock time on a shift as an instant: a time before the shift starts is
 * after midnight, the next day. Not a time: null.
 */
export function timeOnShift(
  shift: { starts_at: string },
  hhmm: string,
): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null
  const day = osloDay(shift.starts_at)
  return osloInstant(
    hhmm < osloTime(shift.starts_at) ? addDays(day, 1) : day,
    hhmm,
  )
}

/** The best answer someone gave for any of the given shifts, or null. */
export function dayAnswer(
  member: PoolMember,
  shiftIds: number[],
): WishAnswer | null {
  let best: WishAnswer | null = null
  for (const id of shiftIds) {
    const answer = member.wishes[String(id)]
    if (answer && (best === null || ANSWER_RANK[answer] < ANSWER_RANK[best]))
      best = answer
  }
  return best
}

/**
 * The pool for one day, when the leader picks a day before a place: the bar's
 * own people first, then by their answer for the day's shifts (want, can, no
 * answer, cannot or week off), then the fewest other days they want or can
 * take, then fewest shifts this week.
 */
export function rankByDay(
  pool: PoolMember[],
  shiftIds: number[],
  groupId: number,
  weekShiftIds: number[] = [],
): PoolMember[] {
  const key = (member: PoolMember): (number | string)[] => [
    member.member_of === groupId ? 0 : 1,
    member.week_off ? 3 : (ANSWER_RANK[dayAnswer(member, shiftIds) ?? ""] ?? 2),
    otherOptions(member, weekShiftIds, shiftIds),
    member.shifts_this_week,
    member.name.toLocaleLowerCase("nb"),
  ]
  return [...pool].sort((a, b) => compareKeys(key(a), key(b)))
}

/**
 * Someone this bar's leader must find a shift for: one of the bar's own people
 * on trial without a trial shift, or in training without a shift this week.
 * They stay at the top of the pool, whichever place is chosen. People from
 * other bars get their training shifts in their own bar.
 */
export function needsTrainingShift(
  member: PoolMember,
  groupId: number,
): boolean {
  if (member.member_of !== groupId) return false
  if (member.trial) return !member.trial.has_trial_shift
  return (
    Object.values(member.qualifications).includes("in_training") &&
    member.shifts_this_week === 0
  )
}

export type FitNote = "weekOff" | "cannot" | "notQualified" | "onlySkiftleder"

export type PlaceFit = {
  answer: "want" | "can" | "cannot" | null
  notes: FitNote[]
  // good: answered want and nothing against; ok: can or no answer; poor: a note.
  tone: "good" | "ok" | "poor"
  // Someone off sick on the place, whom this person would replace.
  replaces: string | null
  // Required courses they lack; Personal refuses unless a leader may override.
  missingCourses: string[]
}

/**
 * How well the chosen person fits a free place, for when a leader picks the
 * person first. Only a hint: Personal checks every rule when they are placed.
 */
export function placeFit(
  member: PoolMember,
  shift: BoardShift,
  place: BoardPlace,
): PlaceFit {
  const answer = member.week_off
    ? null
    : (member.wishes[String(shift.shift_id)] ?? null)
  const notes: FitNote[] = []
  if (member.week_off) notes.push("weekOff")
  if (answer === "cannot") notes.push("cannot")
  const kind = place.place_kind
  const qualified =
    member.qualifications[kind] !== undefined ||
    (member.trial !== null && kind !== "skiftleder")
  if (!qualified) {
    notes.push(kind === "skiftleder" ? "onlySkiftleder" : "notQualified")
  }
  const replaces = place.placements.find(p => p.absent)?.name ?? null
  const missing = member.missing_courses
  // A missing course is shown, and the leader confirms it when placing.
  const tone =
    notes.length > 0
      ? "poor"
      : answer === "want" && missing.length === 0
        ? "good"
        : "ok"
  return {
    answer,
    notes,
    tone,
    replaces,
    missingCourses: missing.map(c => c.name),
  }
}

/**
 * The bar the board opens on: the one asked for, else the leader's own bar
 * (where they have a verv), else the last one they used, else the first.
 */
export function chooseGroup<T extends { group_id: number; own: boolean }>(
  groups: T[],
  asked: number | null,
  lastUsed: number | null,
): T {
  return (
    groups.find(g => g.group_id === asked) ??
    groups.find(g => g.own) ??
    groups.find(g => g.group_id === lastUsed) ??
    groups[0]
  )
}

/** The week with each shift's English title on an English page, where it has one. */
export function localizeTitles(week: BoardWeek, locale: string): BoardWeek {
  if (locale !== "en") return week
  return {
    ...week,
    shifts: week.shifts.map(shift => ({
      ...shift,
      title: shift.title_en ?? shift.title,
    })),
  }
}
