"use server"

import type { ActionResult } from "../domain/types"
import { callShifts, type PersonalResult } from "../server/personal"

/**
 * The leader's changes to a week. Each one runs on the Next server as the
 * logged-in leader, sends the week version it read, and returns the new
 * version, or Personal's error code for the board to show. Personal checks
 * every rule and permission; nothing here decides who may do what.
 */

function result(answer: PersonalResult<unknown>): ActionResult {
  return answer.ok
    ? { ok: true, version: answer.version }
    : { ok: false, code: answer.code, data: answer.data }
}

function positive(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

function invalid(): ActionResult {
  return { ok: false, code: "invalid_input", data: {} }
}

export async function placeVolunteer(input: {
  placeId: number
  volunteerId: number
  override: boolean
  version: number
}): Promise<ActionResult> {
  if (!positive(input.placeId) || !positive(input.volunteerId)) return invalid()
  return result(
    await callShifts(`/places/${input.placeId}/placements`, null, {
      method: "POST",
      body: { volunteer_id: input.volunteerId, override: input.override },
      version: input.version,
    }),
  )
}

export async function removePlacement(input: {
  placementId: number
  version: number
}): Promise<ActionResult> {
  if (!positive(input.placementId)) return invalid()
  return result(
    await callShifts(`/placements/${input.placementId}`, null, {
      method: "DELETE",
      version: input.version,
    }),
  )
}

/**
 * Places every suggestion in turn, each with the version the previous one
 * returned. Stops at the first refusal, so the leader sees what is left.
 */
export async function acceptSuggestions(input: {
  pairs: { placeId: number; volunteerId: number }[]
  version: number
}): Promise<ActionResult & { placed: number }> {
  let version: number | null = input.version
  let placed = 0
  for (const pair of input.pairs) {
    if (!positive(pair.placeId) || !positive(pair.volunteerId)) {
      return { ...invalid(), placed }
    }
    const answer: PersonalResult<unknown> = await callShifts(
      `/places/${pair.placeId}/placements`,
      null,
      {
        method: "POST",
        body: { volunteer_id: pair.volunteerId, override: false },
        version,
      },
    )
    if (!answer.ok) return { ...result(answer), placed }
    version = answer.version
    placed += 1
  }
  return { ok: true, version, placed }
}

export async function setWeekState(input: {
  groupId: number
  week: string
  publish: boolean
  version: number
}): Promise<ActionResult> {
  if (!positive(input.groupId) || !/^\d{4}-\d{2}-\d{2}$/.test(input.week)) {
    return invalid()
  }
  const action = input.publish ? "publish" : "unpublish"
  return result(
    await callShifts(
      `/groups/${input.groupId}/weeks/${input.week}/${action}`,
      null,
      {
        method: "POST",
        version: input.version,
      },
    ),
  )
}

export async function copyPreviousWeek(input: {
  groupId: number
  week: string
  fromWeek: string
}): Promise<ActionResult> {
  const day = /^\d{4}-\d{2}-\d{2}$/
  if (
    !positive(input.groupId) ||
    !day.test(input.week) ||
    !day.test(input.fromWeek)
  ) {
    return invalid()
  }
  return result(
    await callShifts(
      `/groups/${input.groupId}/weeks/${input.week}/copy`,
      null,
      {
        method: "POST",
        body: { from_week: input.fromWeek },
      },
    ),
  )
}

export async function setTakesTrainees(input: {
  groupId: number
  volunteerId: number
  placeKind: "skiftleder" | "skjenker" | "kokk"
  takesTrainees: boolean
}): Promise<ActionResult> {
  if (!positive(input.groupId) || !positive(input.volunteerId)) return invalid()
  return result(
    await callShifts(
      `/groups/${input.groupId}/volunteers/${input.volunteerId}/qualifications/${input.placeKind}/takes-trainees`,
      null,
      { method: "PUT", body: { takes_trainees: input.takesTrainees } },
    ),
  )
}
