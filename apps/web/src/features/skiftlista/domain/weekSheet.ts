import {
  buildGrid,
  isoWeekNumber,
  osloTime,
  placeSlots,
  rowSlots,
  type TrainingRole,
  trainingRoles,
} from "./board"
import type { BoardPlace, BoardShift, BoardWeek, PoolMember } from "./types"
import { excelDate, type Sheet, type SheetCell } from "./xlsx"

export type WeekSheetLabels = {
  week: string
  weekday: (day: string) => string
  absent: string
  trial: string
  training: string
  cancelled: string
}

const FIRST_WIDTH = 21.5
const DAY_WIDTH = 24

/**
 * The week laid out like the bars' shared spreadsheet (Stjernesalen's sheet):
 * the days across, a row of weekday names and a row of dates, then per shift
 * a time row and the people under it, the skiftleder first and in bold. Notes
 * go in brackets after the name: absence, own times, trial or training. A
 * free place is an empty pink cell. The places line up across the days as on
 * the board; a day with two shifts in one row gets a time row for each.
 */
export function weekSheet(
  week: BoardWeek,
  pool: PoolMember[],
  labels: WeekSheetLabels,
): Sheet {
  const grid = buildGrid(week)
  const members = new Map(pool.map(m => [m.volunteer_id, m]))
  const roles = new Map<number, Map<number, TrainingRole>>()
  const label = `${labels.week} ${isoWeekNumber(week.week_start)}`
  const rows: SheetCell[][] = [
    [
      { value: label, style: "label" },
      ...grid.days.map(day => ({
        value: labels.weekday(day),
        style: "weekday" as const,
      })),
    ],
    [
      null,
      ...grid.days.map(day => ({
        value: excelDate(day),
        style: "date" as const,
      })),
    ],
  ]

  for (const row of grid.rows) {
    const depth = Math.max(1, ...row.cells.map(cell => cell.length))
    for (let k = 0; k < depth; k++) {
      const shifts = row.cells.map(cell => cell[k] ?? null)
      const title =
        k === 0 ? row.title : (shifts.find(s => s !== null)?.title ?? "")
      rows.push([
        title ? { value: title, style: "label" } : null,
        ...shifts.map(shift => timeCell(shift, labels)),
      ])
      const slots = rowSlots(shifts.map(shift => (shift ? [shift] : []))) ?? []
      for (const slot of slots) {
        const places = shifts.map(shift => {
          if (!shift) return null
          const index = placeSlots(shift).indexOf(slot)
          if (index < 0) return null
          let trainees = roles.get(shift.shift_id)
          if (!trainees) {
            trainees = trainingRoles(shift, members)
            roles.set(shift.shift_id, trainees)
          }
          return { shift, place: shift.places[index], roles: trainees }
        })
        const lines = Math.max(
          1,
          ...places.map(p => p?.place.placements.length ?? 0),
        )
        for (let line = 0; line < lines; line++) {
          rows.push([
            null,
            ...places.map(p => (p ? nameCell(p, line, members, labels) : null)),
          ])
        }
      }
    }
  }

  return {
    name: label,
    widths: [FIRST_WIDTH, ...grid.days.map(() => DAY_WIDTH)],
    rows,
  }
}

function timeCell(
  shift: BoardShift | null,
  labels: WeekSheetLabels,
): SheetCell {
  if (!shift) return { value: "", style: "time" }
  const time = `${osloTime(shift.starts_at)}-${osloTime(shift.ends_at)}`
  return {
    value: shift.cancelled ? `${time} (${labels.cancelled})` : time,
    style: "time",
  }
}

function nameCell(
  {
    shift,
    place,
    roles,
  }: {
    shift: BoardShift
    place: BoardPlace
    roles: Map<number, TrainingRole>
  },
  line: number,
  members: Map<number, PoolMember>,
  labels: WeekSheetLabels,
): SheetCell {
  const style = place.place_kind === "skiftleder" ? "leader" : "name"
  const placement = place.placements[line]
  if (!placement) return { value: "", style }
  const notes: string[] = []
  if (placement.absent) notes.push(labels.absent)
  if (placement.arrives_at || placement.leaves_at) {
    notes.push(
      `${osloTime(placement.arrives_at ?? shift.starts_at)}-${osloTime(placement.leaves_at ?? shift.ends_at)}`,
    )
  }
  if (roles.get(placement.placement_id) === "trainee") {
    notes.push(
      members.get(placement.volunteer_id)?.trial
        ? labels.trial
        : labels.training,
    )
  }
  return {
    value: notes.length
      ? `${placement.name} (${notes.join(", ")})`
      : placement.name,
    style,
  }
}
