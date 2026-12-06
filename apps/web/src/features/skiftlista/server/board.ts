import "server-only"

import { z } from "zod"
import { chooseGroup } from "../domain/board"
import {
  type BoardWeek,
  groupSchema,
  type PoolMember,
  poolMemberSchema,
  type ShiftGroup,
  type Suggestion,
  suggestionSchema,
  weekSchema,
} from "../domain/types"
import { callShifts } from "./personal"

export type BoardLoad =
  | { status: "login-required" }
  | { status: "forbidden" }
  | { status: "no-groups" }
  | { status: "unavailable" }
  | {
      status: "ready"
      groups: ShiftGroup[]
      group: ShiftGroup
      week: BoardWeek
      pool: PoolMember[]
      // Shown on the board after "Lag forslag".
      suggestions: Suggestion[] | null
      // Always read: the pool puts the engine's choice for a place first.
      hints: Suggestion[]
    }

function failure(code: string): BoardLoad {
  if (code === "login_required") return { status: "login-required" }
  if (code === "not_permitted") return { status: "forbidden" }
  return { status: "unavailable" }
}

/**
 * Everything the board needs for one bar and week, read as the logged-in
 * leader. The engine's suggestions are always read, so the pool can put its
 * choice for a place first, since it plans the whole week at once; they are
 * shown on the board only when the leader pressed "Lag forslag".
 */
export async function loadBoard({
  groupId,
  lastUsed,
  week,
  withSuggestions,
}: {
  groupId: number | null
  lastUsed: number | null
  week: string
  withSuggestions: boolean
}): Promise<BoardLoad> {
  const groups = await callShifts("/groups", z.array(groupSchema))
  if (!groups.ok) return failure(groups.code)
  if (groups.data.length === 0) return { status: "no-groups" }
  const group = chooseGroup(groups.data, groupId, lastUsed)
  const base = `/groups/${group.group_id}/weeks/${week}`

  const [board, pool, suggestions] = await Promise.all([
    callShifts(base, weekSchema),
    callShifts(`${base}/pool`, z.array(poolMemberSchema)),
    callShifts(`${base}/suggestions`, z.array(suggestionSchema)),
  ])
  if (!board.ok) return failure(board.code)
  if (!pool.ok) return failure(pool.code)
  return {
    status: "ready",
    groups: groups.data,
    group,
    week: board.data,
    pool: pool.data,
    suggestions: withSuggestions && suggestions.ok ? suggestions.data : null,
    hints: suggestions.ok ? suggestions.data : [],
  }
}
