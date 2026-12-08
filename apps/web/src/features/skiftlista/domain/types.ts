import { z } from "zod"

/**
 * What Kvarteret Personal's leader API (`/api/v1/shifts`) sends. Errors and
 * warnings are codes with data, never text: the page turns a code into
 * Norwegian or English through the `Skiftlista` messages.
 */

export const placeKindSchema = z.enum(["skiftleder", "skjenker", "kokk"])
export type PlaceKind = z.infer<typeof placeKindSchema>

export const wishAnswerSchema = z.enum(["want", "can", "cannot"])
export type WishAnswer = z.infer<typeof wishAnswerSchema>

export const codeBodySchema = z.object({
  code: z.string(),
  data: z.record(z.string(), z.unknown()),
})
export type CodeBody = z.infer<typeof codeBodySchema>

/** Who is logged in, and which of Personal's links they get in the top bar. */
export const meSchema = z.object({
  name: z.string(),
  admin: z.boolean(),
  manages: z.boolean(),
  pending_applications: z.number().int(),
})
export type Me = z.infer<typeof meSchema>

export const warningSchema = codeBodySchema.extend({
  severity: z.enum(["problem", "warning"]),
})
export type ShiftWarning = z.infer<typeof warningSchema>

export const groupSchema = z.object({
  group_id: z.number(),
  name: z.string(),
  // The leader has a verv here this semester.
  own: z.boolean().default(false),
})
export type ShiftGroup = z.infer<typeof groupSchema>

const placementSchema = z.object({
  placement_id: z.number(),
  place_id: z.number(),
  volunteer_id: z.number(),
  name: z.string(),
  arrives_at: z.string().nullable(),
  leaves_at: z.string().nullable(),
  absent: z.boolean(),
  absence_message: z.string().nullable(),
  wish: wishAnswerSchema.nullable(),
  warnings: z.array(warningSchema),
})
export type BoardPlacement = z.infer<typeof placementSchema>

const placeSchema = z.object({
  place_id: z.number(),
  place_kind: placeKindSchema,
  position: z.number(),
  placements: z.array(placementSchema),
})
export type BoardPlace = z.infer<typeof placeSchema>

const shiftSchema = z.object({
  shift_id: z.number(),
  group_id: z.number(),
  title: z.string(),
  // The title in English. Null: use the title.
  title_en: z.string().nullable().default(null),
  venue: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  cancelled: z.boolean(),
  places: z.array(placeSchema),
  // Who asked for the shift after the week was published and is not on it.
  requested_by: z.array(z.number()).default([]),
  wish_counts: z.object({
    want: z.number(),
    can: z.number(),
    cannot: z.number(),
    unanswered: z.number(),
  }),
  warnings: z.array(warningSchema),
})
export type BoardShift = z.infer<typeof shiftSchema>

export const weekSchema = z.object({
  group_id: z.number(),
  week_start: z.string(),
  state: z.enum(["draft", "published"]),
  version: z.number(),
  changed_after_publish_at: z.string().nullable(),
  shifts: z.array(shiftSchema),
})
export type BoardWeek = z.infer<typeof weekSchema>

export const poolMemberSchema = z.object({
  volunteer_id: z.number(),
  name: z.string(),
  member_of: z.number(),
  qualifications: z.record(z.string(), z.enum(["in_training", "approved"])),
  shifts_this_week: z.number(),
  shifts_this_month: z.number(),
  // not_expected: no answer, and none expected here (another bar's member, or
  // a board member who does not work in this bar).
  answer_status: z.enum(["not_answered", "started", "done", "not_expected"]),
  // For a board member: the bars they work in. Null for everyone else.
  work_bars: z.array(z.number()).nullable().default(null),
  wishes: z.record(z.string(), wishAnswerSchema),
  week_off: z.boolean(),
  week_note: z.string().nullable(),
  trial: z
    .object({ ends_on: z.string(), has_trial_shift: z.boolean() })
    .nullable(),
  // Place kinds they take training shifts for: skiftleder (training
  // skiftledere), skjenker or kokk (training new members).
  trains: z.array(placeKindSchema).default([]),
  // Finished shifts since training started, per place kind in training.
  training: z
    .array(
      z.object({
        place_kind: placeKindSchema,
        done: z.number(),
        required: z.number(),
        ready: z.boolean(),
      }),
    )
    .default([]),
  // Required courses with no valid completion this week.
  missing_courses: z
    .array(
      z.object({
        course_id: z.number(),
        name: z.string(),
      }),
    )
    .default([]),
})
export type PoolMember = z.infer<typeof poolMemberSchema>

export const suggestionSchema = z.object({
  place_id: z.number(),
  shift_id: z.number(),
  volunteer_id: z.number(),
  answer: wishAnswerSchema,
  shifts_so_far: z.number(),
  role: z.enum(["trainee", "trainer"]).nullable().default(null),
})
export type Suggestion = z.infer<typeof suggestionSchema>

/** What a server action returns to the board. */
export type ActionResult =
  | { ok: true; version: number | null }
  | { ok: false; code: string; data: Record<string, unknown> }
