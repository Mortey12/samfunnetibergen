"use client"

import { ArrowLeftRight, Clock, GraduationCap, X } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { selectionControlVariants } from "@/components/ui/selection-control"
import { Tag } from "@/components/ui/tag"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup } from "@/components/ui/toggle-group"
import { usePathname, useRouter } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import {
  acceptSuggestions,
  copyPreviousWeek,
  movePlacement,
  placeVolunteer,
  rememberBar,
  removePlacement,
  removeQualification,
  setPlacementTimes,
  setQualification,
  setTakesTrainees,
  setVolunteerWeek,
  setWeekState,
  setWorkBars,
} from "../actions/board"
import {
  absentOn,
  addDays,
  type BoardFocus,
  buildGrid,
  dayAnswer,
  dayMark,
  filterPool,
  firstPhoneDay,
  isFree,
  isoWeekNumber,
  mergeCourseWarnings,
  needsTrainingShift,
  osloDay,
  osloTime,
  otherWantDays,
  type PoolFilter,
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
  warningCounts,
  weekDays,
} from "../domain/board"
import type {
  ActionResult,
  BoardPlace,
  BoardShift,
  BoardWeek,
  PoolMember,
  ShiftGroup,
  ShiftWarning,
  Suggestion,
} from "../domain/types"
import { weekSheet } from "../domain/weekSheet"
import { xlsx } from "../domain/xlsx"
import { DayLinkButton } from "./DayLinkButton"

type Selected = { place: BoardPlace; shift: BoardShift }
type Failure = {
  code: string
  data: Record<string, unknown>
}

// A refusal a leader may confirm, as Personal sends it in confirmation_required.
type Reason = { code: string; data: Record<string, unknown> }

type Confirm = {
  name: string
  reasons: Reason[]
  confirm: () => void
}

const card = "rounded-base border-2 border-border bg-card shadow-shadow"
// The design system has no yellow tag; warnings use the orange secondary
// colour so they read differently from the red problems.
const warningTag = "border-secondary bg-secondary text-secondary-foreground"

// What a clicked counter points out: the person, the shift's own warning or the free place.
const pointedOutFrame = "ring-2 ring-foreground ring-offset-2"

function daysUntil(day: string, today: string): number {
  const ms = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  return Math.max(0, Math.round(ms / 86400000))
}

export function Board({
  week,
  groups,
  pool,
  suggestions,
  hints,
  today,
}: {
  week: BoardWeek
  // The bars the leader plans, for a board member's «Jobber i».
  groups: ShiftGroup[]
  pool: PoolMember[]
  suggestions: Suggestion[] | null
  // The engine's suggestions for the week, for ranking the pool.
  hints: Suggestion[]
  today: string
}) {
  const t = useTranslations("Skiftlista")
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()
  const [selected, setSelected] = useState<Selected | null>(null)
  // The person chosen first, when a leader starts from the pool.
  const [chosen, setChosen] = useState<number | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  // The person whose qualifications are being changed.
  const [qualifying, setQualifying] = useState<number | null>(null)
  // Someone being moved to another place.
  const [moving, setMoving] = useState<{
    placementId: number
    name: string
  } | null>(null)
  // The placement whose arrive and leave times are being set.
  const [timing, setTiming] = useState<number | null>(null)
  const [filters, setFilters] = useState<PoolFilter[]>([])
  const [focus, setFocus] = useState<BoardFocus | null>(null)
  const [search, setSearch] = useState("")
  const [pending, startTransition] = useTransition()
  const [reportOpen, setReportOpen] = useState(false)
  // Publishing a draft week with free places asks about the suggestions first.
  const [publishAsk, setPublishAsk] = useState(false)
  // A day picked in the header: the pool is sorted by the answers for that day.
  const [day, setDay] = useState<string | null>(null)
  // The day shown on a phone, one day at a time.
  const [phoneDay, setPhoneDay] = useState<string | null>(null)
  const poolRef = useRef<HTMLElement>(null)
  const poolHeight = useFitToScreen(poolRef)

  // The board opens on this bar next time, unless the leader has their own.
  useEffect(() => {
    void rememberBar(week.group_id)
  }, [week.group_id])

  function downloadSheet() {
    const weekday = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      timeZone: "UTC",
    })
    const sheet = weekSheet(week, pool, {
      week: t("sheet.week"),
      weekday: day => {
        const name = weekday.format(new Date(`${day}T00:00:00Z`))
        return name.charAt(0).toUpperCase() + name.slice(1)
      },
      absent: t("sheet.absent"),
      trial: t("sheet.trial"),
      training: t("sheet.training"),
      cancelled: t("sheet.cancelled"),
    })
    const blob = new Blob([xlsx(sheet)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `skiftlista-uke-${isoWeekNumber(week.week_start)}.xlsx`
    link.click()
    URL.revokeObjectURL(url)
  }

  const grid = useMemo(() => buildGrid(week), [week])
  const summary = useMemo(() => summarize(week, pool), [week, pool])
  const names = useMemo(
    () => new Map(pool.map(m => [m.volunteer_id, m.name])),
    [pool],
  )
  const members = useMemo(
    () => new Map(pool.map(m => [m.volunteer_id, m])),
    [pool],
  )
  const chosenMember = chosen === null ? undefined : members.get(chosen)
  const qualifyingMember =
    qualifying === null ? undefined : members.get(qualifying)
  const suggestedFor = useMemo(
    () => new Map((suggestions ?? []).map(s => [s.place_id, s])),
    [suggestions],
  )
  const dayShiftIds = day
    ? week.shifts
        .filter(s => !s.cancelled && osloDay(s.starts_at) === day)
        .map(s => s.shift_id)
    : []
  const filteredPool = filterPool(pool, filters, search)
  // Who asks for the chosen shift, or for a shift on the chosen day.
  const asking = new Set(
    selected
      ? selected.shift.requested_by
      : week.shifts
          .filter(s => dayShiftIds.includes(s.shift_id))
          .flatMap(s => s.requested_by),
  )
  const weekShiftIds = week.shifts
    .filter(s => !s.cancelled)
    .map(s => s.shift_id)
  // The engine's choice for the chosen place.
  const suggestedHere = selected
    ? (hints.find(h => h.place_id === selected.place.place_id)?.volunteer_id ??
      null)
    : null
  // Who is already on the chosen shift, and who of them reported absence.
  const onSelected = selected
    ? selected.shift.places.flatMap(place => place.placements)
    : []
  const onSelectedIds = onSelected.map(p => p.volunteer_id)
  const absentOnSelected = onSelected
    .filter(p => p.absent)
    .map(p => p.volunteer_id)
  // The shifts the pool is answering for: the chosen place's, or the day's.
  const contextShiftIds = selected
    ? [selected.shift.shift_id]
    : day
      ? dayShiftIds
      : []
  const visiblePool =
    day && !selected
      ? rankByDay(filteredPool, dayShiftIds, week.group_id, weekShiftIds)
      : rankPool(
          filteredPool,
          selected
            ? {
                shiftId: selected.shift.shift_id,
                kind: selected.place.place_kind,
                trainedOnShift: selected.shift.places.flatMap(place =>
                  place.placements
                    .filter(p => !p.absent)
                    .flatMap(p => members.get(p.volunteer_id)?.trains ?? []),
                ),
                suggested: suggestedHere,
                requested: selected.shift.requested_by,
                weekShiftIds,
                onShift: onSelectedIds,
              }
            : null,
          week.group_id,
        )
  const weekdayLabel = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  })
  const dayLabel = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })

  function warningText(warning: ShiftWarning): string {
    return t.has(`warnings.${warning.code}`)
      ? t(`warnings.${warning.code}`, warning.data as Record<string, string>)
      : t("warnings.unknown")
  }

  function run(
    action: () => Promise<ActionResult>,
    // When Personal asks the leader to confirm: who, and how to place them anyway.
    confirmAs?: { name: string; confirm: () => void },
    keepSelected = false,
  ) {
    setFailure(null)
    startTransition(async () => {
      const answer = await action()
      if (answer.ok) {
        if (!keepSelected) {
          setSelected(null)
          setChosen(null)
          setMoving(null)
          setTiming(null)
        }
      } else if (answer.code === "confirmation_required" && confirmAs) {
        setConfirm({
          ...confirmAs,
          reasons: (answer.data.reasons as Reason[] | undefined) ?? [],
        })
      } else {
        setFailure({ code: answer.code, data: answer.data })
      }
      router.refresh()
    })
  }

  function placeOn(placeId: number, volunteerId: number, override = false) {
    run(
      () =>
        placeVolunteer({
          placeId,
          volunteerId,
          override,
          version: week.version,
        }),
      {
        name: members.get(volunteerId)?.name ?? "",
        confirm: () => placeOn(placeId, volunteerId, true),
      },
    )
  }

  function moveTo(placeId: number, exchange: boolean, override = false) {
    if (!moving) return
    const current = moving
    run(
      () =>
        movePlacement({
          placementId: current.placementId,
          placeId,
          exchange,
          override,
          version: week.version,
        }),
      {
        name: current.name,
        confirm: () => {
          setMoving(current)
          moveTo(placeId, exchange, true)
        },
      },
    )
  }

  // A refusal as text. A missing course is named, from the pool.
  function reasonText(reason: Reason): string {
    if (reason.code === "prerequisite_not_met") {
      const course = pool
        .flatMap(m => m.missing_courses)
        .find(c => c.course_id === reason.data.course_id)
      if (course) return t("confirm.missingCourse", { name: course.name })
    }
    if (reason.code === "not_qualified") {
      return t("confirm.notQualified", {
        kind: t(`kinds.${String(reason.data.place_kind)}`),
      })
    }
    return t.has(`errors.${reason.code}`)
      ? t(`errors.${reason.code}`, reason.data as Record<string, string>)
      : t("errors.generic")
  }

  function place(volunteerId: number) {
    if (selected) placeOn(selected.place.place_id, volunteerId)
  }

  // The suggestions the publish question offers: those on screen, else the
  // engine's for the week.
  const offered = suggestions ?? hints

  function publish(withSuggestions: Suggestion[] = []) {
    setPublishAsk(false)
    run(async () => {
      let version = week.version
      if (withSuggestions.length > 0) {
        const placed = await acceptSuggestions({
          pairs: withSuggestions.map(s => ({
            placeId: s.place_id,
            volunteerId: s.volunteer_id,
          })),
          version,
        })
        if (!placed.ok) return placed
        version = placed.version ?? version
      }
      return setWeekState({
        groupId: week.group_id,
        week: week.week_start,
        publish: true,
        version,
      })
    })
  }

  function showSuggestions(show: boolean) {
    const params = new URLSearchParams(window.location.search)
    if (show) params.set("forslag", "1")
    else params.delete("forslag")
    router.push(`${pathname}?${params.toString()}`)
  }

  // Someone already on the chosen shift doesn't need it.
  const needsHere = (m: PoolMember) =>
    needsTrainingShift(m, week.group_id) &&
    !onSelectedIds.includes(m.volunteer_id)
  const needsShift = visiblePool.filter(needsHere)
  const others = visiblePool.filter(m => !needsHere(m))
  const trainedOnSelected = selected
    ? selected.shift.places.flatMap(place =>
        place.placements
          .filter(p => !p.absent)
          .flatMap(p => members.get(p.volunteer_id)?.trains ?? []),
      )
    : []

  function renderMember(member: PoolMember) {
    const answer = selected
      ? member.wishes[String(selected.shift.shift_id)]
      : day
        ? (dayAnswer(member, dayShiftIds) ?? undefined)
        : undefined
    return (
      <li key={member.volunteer_id}>
        <button
          type="button"
          disabled={pending}
          aria-pressed={selected ? undefined : chosen === member.volunteer_id}
          aria-label={
            selected ? undefined : t("pool.choosePerson", { name: member.name })
          }
          onClick={() =>
            selected
              ? place(member.volunteer_id)
              : setChosen(
                  chosen === member.volunteer_id ? null : member.volunteer_id,
                )
          }
          className={cn(
            selectionControlVariants({
              selected: false,
              size: "none",
            }),
            "flex w-full items-start justify-between gap-2 px-3 py-2 text-left",
            {
              "border-primary": member.trial !== null,
              "border-2 border-primary bg-primary/10":
                chosen === member.volunteer_id,
            },
          )}
        >
          <span className="flex flex-col">
            <span className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 font-heading">{member.name}</span>
              <QualificationMarks member={member} />
            </span>
            {asking.has(member.volunteer_id) && (
              <Tag
                className="w-fit text-xs normal-case tracking-normal"
                variant="outline"
              >
                {t("pool.requested")}
              </Tag>
            )}
            {suggestedHere === member.volunteer_id && (
              <Tag
                className="w-fit text-xs normal-case tracking-normal"
                variant="outline"
              >
                {t("pool.suggestedHere")}
              </Tag>
            )}
            {absentOnSelected.includes(member.volunteer_id) && (
              <Tag
                className="w-fit text-xs normal-case tracking-normal"
                variant="destructive"
              >
                {t("board.absent")}
              </Tag>
            )}
            {contextShiftIds.length > 0 &&
              otherWantDays(member, week.shifts, contextShiftIds).length >
                0 && (
                <span className="text-xs text-foreground-muted">
                  {t("pool.alsoWants", {
                    days: otherWantDays(member, week.shifts, contextShiftIds)
                      .map(d => weekdayLabel.format(new Date(`${d}T12:00:00Z`)))
                      .join(", "),
                  })}
                </span>
              )}
            <span className="text-xs text-foreground-muted">
              {member.trial
                ? `${t("pool.trial", { days: daysUntil(member.trial.ends_on, today) })} · ${
                    member.trial.has_trial_shift
                      ? t("pool.trialShift")
                      : t("pool.noTrialShift")
                  }`
                : member.week_off
                  ? t("pool.weekOff")
                  : t("pool.shiftsThisWeek", {
                      count: member.shifts_this_week,
                    })}
            </span>
            {member.member_of !== week.group_id && (
              <span className="text-xs text-foreground-muted">
                {t("pool.otherGroup")}
              </span>
            )}
            {selected &&
              needsTrainingShift(member, week.group_id) &&
              !trainedOnSelected.includes(selected.place.place_kind) && (
                <span className="text-xs text-primary">
                  {t("pool.noTrainerHere")}
                </span>
              )}
            {member.missing_courses.length > 0 && (
              <span className="text-xs text-primary">
                {t("pool.missingCourses", {
                  names: member.missing_courses.map(c => c.name).join(", "),
                })}
              </span>
            )}
            {member.training.map(progress => (
              <span
                key={progress.place_kind}
                className="text-xs text-foreground-muted"
              >
                {t("pool.trainingProgress", {
                  kind: t(`kinds.${progress.place_kind}`),
                  // Past the number needed, "klar for godkjenning" says the rest.
                  done: Math.min(progress.done, progress.required),
                  required: progress.required,
                })}
                {progress.ready && ` · ${t("pool.readyToApprove")}`}
              </span>
            ))}
            {member.week_note && (
              <span className="text-xs italic text-foreground-muted">
                «{member.week_note}»
              </span>
            )}
          </span>
          {(selected || day) &&
            // No «Ikke svart» for someone not expected to answer here.
            (answer || member.answer_status !== "not_expected") && (
              <Tag
                className="shrink-0 whitespace-nowrap normal-case tracking-normal"
                variant={
                  answer === "cannot"
                    ? "destructive"
                    : answer === "want"
                      ? "success"
                      : "outline"
                }
              >
                {t(`wish.${answer ?? "none"}`)}
              </Tag>
            )}
        </button>
        <button
          type="button"
          disabled={pending}
          aria-label={t("qualifications.openFor", { name: member.name })}
          onClick={() => setQualifying(member.volunteer_id)}
          className="mt-1 text-xs text-foreground-muted underline underline-offset-2 hover:text-foreground"
        >
          {t("qualifications.open")}
        </button>
      </li>
    )
  }

  const errorText = failure
    ? failure.code === "not_found" && failure.data.kind === "Qualification"
      ? t("errors.qualificationElsewhere")
      : t.has(`errors.${failure.code}`)
        ? t(`errors.${failure.code}`, failure.data as Record<string, string>)
        : t("errors.generic")
    : null

  // A counter that has dropped to nothing points out nothing.
  const pointedOut = focus && summary[focus] > 0 ? focus : null

  useEffect(() => {
    if (!pointedOut) return
    document.querySelector("[data-pointed-out]")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
      inline: "center",
    })
  }, [pointedOut])

  function counter(kind: BoardFocus, tag: ReactNode) {
    return (
      <button
        type="button"
        aria-pressed={pointedOut === kind}
        title={t("counters.pointOut")}
        onClick={() => setFocus(pointedOut === kind ? null : kind)}
        className={cn(
          "focus-brutal rounded-base transition-opacity hover:opacity-80",
          pointedOut && pointedOut !== kind && "opacity-50",
          pointedOut === kind && "ring-2 ring-foreground ring-offset-2",
        )}
      >
        {tag}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {week.state === "draft" && (
        <Alert variant="warm">
          <AlertDescription>{t("header.draftNotice")}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {summary.problems > 0 &&
            counter(
              "problems",
              <Tag variant="destructive">
                {t("counters.problems", { count: summary.problems })}
              </Tag>,
            )}
          {summary.warnings > 0 &&
            counter(
              "warnings",
              <Tag className={warningTag}>
                {t("counters.warnings", { count: summary.warnings })}
              </Tag>,
            )}
          {summary.free > 0 ? (
            counter(
              "free",
              <Tag>{t("counters.free", { count: summary.free })}</Tag>,
            )
          ) : (
            <Tag>{t("counters.free", { count: summary.free })}</Tag>
          )}
          {summary.trialWithoutShift.length > 0 && (
            <button
              type="button"
              aria-pressed={filters.includes("trial")}
              title={t("counters.showInPool")}
              onClick={() =>
                setFilters(current =>
                  current.includes("trial")
                    ? current.filter(f => f !== "trial")
                    : [...current, "trial"],
                )
              }
              className={cn(
                "focus-brutal rounded-base transition-opacity hover:opacity-80",
                filters.includes("trial") &&
                  "ring-2 ring-foreground ring-offset-2",
              )}
            >
              <Tag className={warningTag}>
                {t("counters.trialWithoutShift", {
                  count: summary.trialWithoutShift.length,
                })}
              </Tag>
            </button>
          )}
        </div>
        <div className="hidden flex-wrap gap-2 md:flex">
          {week.state === "draft" && (
            <Button
              disabled={pending}
              onClick={() =>
                run(() =>
                  copyPreviousWeek({
                    groupId: week.group_id,
                    week: week.week_start,
                    fromWeek: addDays(week.week_start, -7),
                  }),
                )
              }
              size="sm"
              variant="neutral"
            >
              {t("actions.copyPrevious")}
            </Button>
          )}
          <Button onClick={downloadSheet} size="sm" variant="neutral">
            {t("actions.exportSheet")}
          </Button>
          <Button
            aria-expanded={reportOpen}
            // Red border, so testers find it.
            className="border-destructive"
            onClick={() => setReportOpen(open => !open)}
            size="sm"
            variant="neutral"
          >
            {t("actions.reportBug")}
          </Button>
          <Button
            disabled={pending}
            onClick={() => showSuggestions(suggestions === null)}
            size="sm"
            variant="neutral"
          >
            {suggestions === null
              ? t("actions.suggest")
              : t("actions.hideSuggestions")}
          </Button>
          {suggestions !== null && suggestions.length > 0 && (
            <Button
              disabled={pending}
              onClick={() =>
                run(() =>
                  acceptSuggestions({
                    pairs: suggestions.map(s => ({
                      placeId: s.place_id,
                      volunteerId: s.volunteer_id,
                    })),
                    version: week.version,
                  }),
                )
              }
              size="sm"
              variant="neutral"
            >
              {t("actions.acceptAll", { count: suggestions.length })}
            </Button>
          )}
          <Button
            disabled={pending}
            onClick={() => {
              if (week.state === "published") {
                run(() =>
                  setWeekState({
                    groupId: week.group_id,
                    week: week.week_start,
                    publish: false,
                    version: week.version,
                  }),
                )
              } else if (summary.free > 0 && offered.length > 0) {
                setPublishAsk(true)
              } else {
                publish()
              }
            }}
            size="sm"
            variant={week.state === "draft" ? "default" : "neutral"}
          >
            {week.state === "draft"
              ? t("actions.publish")
              : t("actions.unpublish")}
          </Button>
        </div>
      </div>

      {reportOpen && (
        <ReportProblem
          page={`${pathname}?bar=${week.group_id}&uke=${week.week_start}`}
          onDone={() => setReportOpen(false)}
        />
      )}
      {suggestions !== null && suggestions.length === 0 && (
        <Alert>
          <AlertDescription>{t("actions.noSuggestions")}</AlertDescription>
        </Alert>
      )}
      {chosenMember && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <p>{t("pool.chosenPerson", { name: chosenMember.name })}</p>
            <Button onClick={() => setChosen(null)} size="sm" variant="neutral">
              {t("actions.clearChoice")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {moving && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <p>{t("move.banner", { name: moving.name })}</p>
            <Button onClick={() => setMoving(null)} size="sm" variant="neutral">
              {t("move.cancel")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {failure && !qualifyingMember && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>{errorText}</p>
          </AlertDescription>
        </Alert>
      )}
      {confirm && (
        <ConfirmPlacement
          name={confirm.name}
          reasons={confirm.reasons.map(reasonText)}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const go = confirm.confirm
            setConfirm(null)
            go()
          }}
        />
      )}
      {publishAsk && (
        <PublishQuestion
          free={summary.free}
          count={offered.length}
          shown={suggestions !== null}
          onCancel={() => setPublishAsk(false)}
          onShow={() => {
            setPublishAsk(false)
            showSuggestions(true)
          }}
          onAccept={() => publish(offered)}
          onPublish={() => publish()}
        />
      )}
      {qualifyingMember && (
        <QualificationsDialog
          disabled={pending}
          error={errorText}
          member={qualifyingMember}
          onClose={() => setQualifying(null)}
          onWeek={patch =>
            run(
              () =>
                setVolunteerWeek({
                  volunteerId: qualifyingMember.volunteer_id,
                  week: week.week_start,
                  ...patch,
                }),
              undefined,
              true,
            )
          }
          groups={groups}
          onWorkBars={groupIds =>
            run(
              () =>
                setWorkBars({
                  volunteerId: qualifyingMember.volunteer_id,
                  groupIds,
                }),
              undefined,
              true,
            )
          }
          onTrains={(kind, on) =>
            run(
              () =>
                setTakesTrainees({
                  groupId: week.group_id,
                  volunteerId: qualifyingMember.volunteer_id,
                  placeKind: kind,
                  takesTrainees: on,
                }),
              undefined,
              true,
            )
          }
          onChange={(kind, status) =>
            run(
              () =>
                status === "none"
                  ? removeQualification({
                      groupId: week.group_id,
                      volunteerId: qualifyingMember.volunteer_id,
                      placeKind: kind,
                    })
                  : setQualification({
                      groupId: week.group_id,
                      volunteerId: qualifyingMember.volunteer_id,
                      placeKind: kind,
                      status,
                    }),
              undefined,
              true,
            )
          }
        />
      )}
      {pending && (
        <p aria-live="polite" className="text-foreground-muted">
          {t("actions.working")}
        </p>
      )}

      <PhoneDay
        week={week}
        day={phoneDay ?? firstPhoneDay(weekDays(week.week_start), today)}
        pending={pending}
        onDay={setPhoneDay}
        onInsert={(free, onShift) => {
          setChosen(null)
          setSelected({ place: free, shift: onShift })
        }}
        onPerson={volunteerId => {
          if (members.has(volunteerId)) setQualifying(volunteerId)
        }}
        onReport={() => setReportOpen(open => !open)}
      />
      {selected && (
        <PhoneSheet
          selected={selected}
          needsShift={needsShift}
          others={others}
          asking={asking}
          suggested={suggestedHere}
          search={search}
          error={failure && !confirm ? errorText : null}
          pending={pending}
          onSearch={setSearch}
          onPick={place}
          onClose={() => setSelected(null)}
        />
      )}

      <div className="hidden gap-6 md:grid xl:grid-cols-[minmax(0,1fr)_20rem]">
        {week.shifts.length === 0 ? (
          <p className="text-foreground-muted">{t("board.noShifts")}</p>
        ) : (
          <div className="overflow-x-auto">
            {/* What the small buttons on a placed person do. */}
            <p className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground-muted">
              <span className="inline-flex items-center gap-1">
                <ArrowLeftRight aria-hidden="true" className="size-4" />
                {t("board.legendMove")}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-4" />
                {t("board.legendTimes")}
              </span>
              <span className="inline-flex items-center gap-1">
                <X aria-hidden="true" className="size-4" />
                {t("board.legendRemove")}
              </span>
            </p>
            <div
              className="grid min-w-[40rem] gap-x-2 gap-y-2"
              style={{
                gridTemplateColumns: `repeat(${grid.days.length}, minmax(0, 1fr))`,
              }}
            >
              {grid.days.map(d => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={day === d}
                  aria-label={t("pool.showDay", {
                    day: dayLabel.format(new Date(`${d}T12:00:00Z`)),
                  })}
                  onClick={() => setDay(day === d ? null : d)}
                  className={cn(
                    "cursor-pointer rounded-base px-2 py-1 text-left font-heading transition-colors hover:bg-secondary/40 focus-visible:outline-2 focus-visible:outline-primary",
                    {
                      "bg-secondary text-secondary-foreground hover:bg-secondary":
                        day === d,
                    },
                  )}
                >
                  {dayLabel.format(new Date(`${d}T12:00:00Z`))}
                </button>
              ))}
              {grid.rows.map(row => (
                <RowCells
                  key={`${row.title}-${row.cells.flat()[0]?.shift_id}`}
                  title={row.title}
                  days={grid.days}
                  cells={row.cells}
                  slots={row.slots}
                  activeDay={day}
                >
                  {(shift: BoardShift, slots: string[] | null) => (
                    <div
                      style={lineSpan(slots)}
                      data-pointed-out={
                        pointedOut && shiftHas(shift, pointedOut)
                          ? ""
                          : undefined
                      }
                      className={cn(
                        card,
                        "p-2 transition-opacity",
                        slots
                          ? "grid grid-rows-subgrid"
                          : "flex flex-col gap-2",
                        { "opacity-60": shift.cancelled },
                        STATUS_BORDER[shiftStatus(shift).state],
                        pointedOut &&
                          !shiftHas(shift, pointedOut) &&
                          "opacity-30",
                      )}
                    >
                      <div
                        style={slots ? { gridRow: 1 } : undefined}
                        className="flex flex-col gap-1"
                      >
                        <ShiftStrip shift={shift} />
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="text-foreground-muted">
                            {osloTime(shift.starts_at)}–
                            {osloTime(shift.ends_at)}
                            {shift.title !== row.title && (
                              <span className="block font-heading text-foreground">
                                {shift.title}
                              </span>
                            )}
                          </span>
                          {shift.cancelled && (
                            <Tag variant="outline">{t("board.cancelled")}</Tag>
                          )}
                        </div>
                      </div>
                      {shift.places.map((place, placeIndex) => {
                        const free = isFree(place)
                        const absent = absentOn(place)
                        const paired =
                          free && absent.length > 0 && !shift.cancelled
                        const isSelected =
                          selected?.place.place_id === place.place_id
                        const suggestion = suggestedFor.get(place.place_id)
                        const fit = chosenMember
                          ? placeFit(chosenMember, shift, place)
                          : null
                        return (
                          <div
                            key={place.place_id}
                            style={
                              slots
                                ? {
                                    gridRow:
                                      slots.indexOf(
                                        placeSlots(shift)[placeIndex],
                                      ) + 2,
                                  }
                                : undefined
                            }
                            className={cn(
                              "flex flex-col gap-1",
                              paired &&
                                "rounded-base border-2 border-destructive/60 bg-destructive/5 p-1",
                            )}
                          >
                            {place.placements.map(p => (
                              <div
                                key={p.placement_id}
                                className={cn(
                                  "flex min-w-0 flex-col gap-1 rounded-base border border-border px-2 py-1 text-sm",
                                  pointedOut &&
                                    placementHas(p, pointedOut) &&
                                    pointedOutFrame,
                                )}
                              >
                                {/* The kind and the remove button on one line, so the name and
                                    the labels below get the whole width. */}
                                <div className="flex flex-wrap items-center justify-between gap-1">
                                  <span className="text-xs uppercase tracking-widest text-foreground-muted">
                                    {t(`kinds.${place.place_kind}`)}
                                  </span>
                                  <span className="flex items-center">
                                    {moving &&
                                    moving.placementId !== p.placement_id ? (
                                      <button
                                        type="button"
                                        disabled={pending}
                                        onClick={() =>
                                          moveTo(place.place_id, true)
                                        }
                                        className="focus-brutal rounded-base px-1 text-xs underline underline-offset-2"
                                      >
                                        {t("move.swap")}
                                      </button>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          aria-label={t("move.start", {
                                            name: p.name,
                                          })}
                                          aria-pressed={
                                            moving?.placementId ===
                                            p.placement_id
                                          }
                                          disabled={pending}
                                          onClick={() =>
                                            setMoving(
                                              moving?.placementId ===
                                                p.placement_id
                                                ? null
                                                : {
                                                    placementId: p.placement_id,
                                                    name: p.name,
                                                  },
                                            )
                                          }
                                          className="focus-brutal rounded-base -my-1 p-1 text-foreground-muted hover:text-foreground"
                                        >
                                          <ArrowLeftRight
                                            aria-hidden="true"
                                            className="size-4"
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          aria-label={t("times.open", {
                                            name: p.name,
                                          })}
                                          aria-pressed={
                                            timing === p.placement_id
                                          }
                                          disabled={pending}
                                          onClick={() =>
                                            setTiming(
                                              timing === p.placement_id
                                                ? null
                                                : p.placement_id,
                                            )
                                          }
                                          className="focus-brutal rounded-base -my-1 p-1 text-foreground-muted hover:text-foreground"
                                        >
                                          <Clock
                                            aria-hidden="true"
                                            className="size-4"
                                          />
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      aria-label={t("actions.remove", {
                                        name: p.name,
                                      })}
                                      disabled={pending}
                                      onClick={() =>
                                        run(() =>
                                          removePlacement({
                                            placementId: p.placement_id,
                                            version: week.version,
                                          }),
                                        )
                                      }
                                      className="focus-brutal rounded-base -my-1 p-1 text-foreground-muted hover:text-foreground"
                                    >
                                      <X
                                        aria-hidden="true"
                                        className="size-4"
                                      />
                                    </button>
                                  </span>
                                </div>
                                <div className="flex min-w-0 flex-col items-start gap-1">
                                  <span
                                    className={cn({ "line-through": p.absent })}
                                  >
                                    {p.name}
                                  </span>
                                  {(p.arrives_at || p.leaves_at) && (
                                    <span className="text-xs text-foreground-muted">
                                      {osloTime(
                                        p.arrives_at ?? shift.starts_at,
                                      )}
                                      –{osloTime(p.leaves_at ?? shift.ends_at)}
                                    </span>
                                  )}
                                  {timing === p.placement_id && (
                                    <PlacementTimes
                                      disabled={pending}
                                      ends={osloTime(shift.ends_at)}
                                      from={osloTime(
                                        p.arrives_at ?? shift.starts_at,
                                      )}
                                      starts={osloTime(shift.starts_at)}
                                      to={osloTime(
                                        p.leaves_at ?? shift.ends_at,
                                      )}
                                      onCancel={() => setTiming(null)}
                                      onSave={(from, to) =>
                                        run(() =>
                                          setPlacementTimes({
                                            placementId: p.placement_id,
                                            arrivesAt:
                                              from === osloTime(shift.starts_at)
                                                ? null
                                                : timeOnShift(shift, from),
                                            leavesAt:
                                              to === osloTime(shift.ends_at)
                                                ? null
                                                : timeOnShift(shift, to),
                                            version: week.version,
                                          }),
                                        )
                                      }
                                    />
                                  )}
                                  {trainingRoles(shift, members).has(
                                    p.placement_id,
                                  ) && (
                                    <Tag
                                      className="max-w-full text-left text-xs whitespace-normal normal-case tracking-normal"
                                      variant="outline"
                                    >
                                      {t(
                                        `roles.${trainingRoles(shift, members).get(p.placement_id)}`,
                                      )}
                                    </Tag>
                                  )}
                                  {p.absent && (
                                    <Tag
                                      className="text-xs"
                                      variant="destructive"
                                    >
                                      {t("board.absent")}
                                    </Tag>
                                  )}
                                  {p.absent && p.absence_message && (
                                    <span
                                      className="block max-w-full truncate text-xs text-foreground-muted"
                                      title={p.absence_message}
                                    >
                                      {p.absence_message}
                                    </span>
                                  )}
                                  {mergeCourseWarnings(p.warnings).map(w => (
                                    <Tag
                                      key={`${w.code}-${JSON.stringify(w.data)}`}
                                      className={cn(
                                        "max-w-full text-left text-xs whitespace-normal normal-case tracking-normal",
                                        w.severity !== "problem" && warningTag,
                                      )}
                                      variant={
                                        w.severity === "problem"
                                          ? "destructive"
                                          : "neutral"
                                      }
                                    >
                                      {warningText(w)}
                                    </Tag>
                                  ))}
                                </div>
                              </div>
                            ))}
                            {free && !shift.cancelled && (
                              <button
                                type="button"
                                aria-pressed={
                                  chosenMember ? undefined : isSelected
                                }
                                aria-label={t(
                                  chosenMember
                                    ? "board.insertLabel"
                                    : "board.selectPlace",
                                  {
                                    name: chosenMember?.name ?? "",
                                    kind: t(`kinds.${place.place_kind}`),
                                    shift: `${dayLabel.format(new Date(`${osloDay(shift.starts_at)}T12:00:00Z`))} ${shift.title} ${osloTime(shift.starts_at)}`,
                                  },
                                )}
                                disabled={pending}
                                onClick={() =>
                                  moving
                                    ? moveTo(place.place_id, false)
                                    : chosenMember
                                      ? placeOn(
                                          place.place_id,
                                          chosenMember.volunteer_id,
                                        )
                                      : setSelected(
                                          isSelected ? null : { place, shift },
                                        )
                                }
                                className={cn(
                                  "focus-brutal flex flex-col items-start rounded-base border-2 border-dashed px-2 py-1 text-left text-sm",
                                  pointedOut === "free" && pointedOutFrame,
                                  fit
                                    ? {
                                        "border-success bg-success/10":
                                          fit.tone === "good",
                                        "border-secondary": fit.tone === "ok",
                                        "border-border opacity-60":
                                          fit.tone === "poor",
                                      }
                                    : isSelected
                                      ? "border-primary text-primary"
                                      : suggestion
                                        ? "border-primary/50 bg-primary/5"
                                        : paired
                                          ? "ml-3 border-destructive"
                                          : "border-border text-foreground-muted",
                                )}
                              >
                                <span className="text-xs uppercase tracking-widest">
                                  {t(`kinds.${place.place_kind}`)}
                                </span>
                                {fit && chosenMember ? (
                                  <>
                                    <span className="font-heading">
                                      {t("board.insert", {
                                        name: chosenMember.name,
                                      })}
                                    </span>
                                    {fit.replaces && (
                                      <span className="text-xs text-foreground-muted">
                                        {t("board.replaces", {
                                          name: fit.replaces,
                                        })}
                                      </span>
                                    )}
                                    {fit.missingCourses.map(course => (
                                      <span
                                        key={course}
                                        className="text-xs text-primary"
                                      >
                                        {t("board.missingCourse", {
                                          name: course,
                                        })}
                                      </span>
                                    ))}
                                    {fit.notes.map(note => (
                                      <span
                                        key={note}
                                        className="text-xs text-primary"
                                      >
                                        {t(`board.notes.${note}`)}
                                      </span>
                                    ))}
                                  </>
                                ) : moving ? (
                                  t("move.here", { name: moving.name })
                                ) : isSelected ? (
                                  t("board.choose")
                                ) : suggestion ? (
                                  `${t("board.suggested")}${suggestion.role ? ` (${t(`roles.${suggestion.role}`)})` : ""}: ${names.get(suggestion.volunteer_id) ?? ""}`
                                ) : paired ? (
                                  <span className="text-destructive">
                                    {t("board.replacementFor", {
                                      name: absent.join(", "),
                                    })}
                                    : {t("board.free").toLowerCase()}
                                  </span>
                                ) : (
                                  t("board.free")
                                )}
                              </button>
                            )}
                          </div>
                        )
                      })}
                      <div
                        style={
                          slots ? { gridRow: slots.length + 2 } : undefined
                        }
                        className="flex flex-col gap-2"
                      >
                        {shift.warnings.map(w => (
                          <Tag
                            key={`${w.code}-${JSON.stringify(w.data)}`}
                            className={cn(
                              "max-w-full text-left text-xs whitespace-normal normal-case tracking-normal",
                              w.severity !== "problem" && warningTag,
                              pointedOut &&
                                warningCounts(w, pointedOut) &&
                                pointedOutFrame,
                            )}
                            variant={
                              w.severity === "problem"
                                ? "destructive"
                                : "neutral"
                            }
                          >
                            {warningText(w)}
                          </Tag>
                        ))}
                        <span className="text-xs text-foreground-muted">
                          {t("board.answers", shift.wish_counts)}
                        </span>
                        {week.state === "published" &&
                          !shift.cancelled &&
                          shift.requested_by.length > 0 && (
                            <button
                              type="button"
                              disabled={pending}
                              aria-label={t("board.showRequests")}
                              onClick={() => {
                                setChosen(null)
                                setSelected({
                                  place:
                                    shift.places.find(isFree) ??
                                    shift.places[0],
                                  shift,
                                })
                              }}
                              className="focus-brutal w-fit rounded-base"
                            >
                              <Tag
                                className="w-fit text-xs normal-case tracking-normal underline underline-offset-2"
                                variant="outline"
                              >
                                {t("board.requests", {
                                  count: shift.requested_by.length,
                                })}
                              </Tag>
                            </button>
                          )}
                        {chosenMember && (
                          <span className="text-xs font-heading">
                            {t("board.answerOf", {
                              name: chosenMember.name,
                              answer: t(
                                `wish.${(chosenMember.week_off ? null : chosenMember.wishes[String(shift.shift_id)]) ?? "none"}`,
                              ).toLocaleLowerCase(locale),
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </RowCells>
              ))}
            </div>
          </div>
        )}

        {/* Beside the board the pool stays in view and only its list scrolls,
            so the bottom of the pool is reached without scrolling the page. */}
        <aside
          ref={poolRef}
          className={cn(
            card,
            "flex max-h-[36rem] min-h-0 flex-col gap-4 p-4 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)] xl:self-start",
            { "border-secondary": day !== null && !selected },
          )}
          style={poolHeight ? { maxHeight: poolHeight } : undefined}
        >
          <h2 className="font-heading text-2xl">{t("pool.title")}</h2>
          {day && !selected ? (
            <div className="flex items-start justify-between gap-2 rounded-base bg-secondary/30 p-2 text-sm">
              <span>
                {t("pool.sortedByDay", {
                  day: dayLabel.format(new Date(`${day}T12:00:00Z`)),
                })}
              </span>
              <Button size="sm" variant="neutral" onClick={() => setDay(null)}>
                {t("pool.clearDay")}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-foreground-muted">
              {selected
                ? t("pool.selected", {
                    shift: `${selected.shift.title} ${osloTime(selected.shift.starts_at)}`,
                    kind: t(`kinds.${selected.place.place_kind}`),
                  })
                : t("pool.pickPlace")}
            </p>
          )}
          {/* Free places are offered to volunteers only in published weeks. */}
          {day && !selected && week.state === "published" && day >= today && (
            <DayLinkButton link={{ groupId: week.group_id, day }} />
          )}
          <Input
            aria-label={t("pool.search")}
            onChange={event => setSearch(event.target.value)}
            placeholder={t("pool.search")}
            value={search}
          />
          <ToggleGroup<PoolFilter>
            onValueChange={setFilters}
            options={(
              ["noShift", "skiftleder", "notAnswered", "trial"] as const
            ).map(value => ({ value, label: t(`pool.filters.${value}`) }))}
            size="default"
            value={filters}
          />
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
            {needsShift.length > 0 && (
              <section
                aria-labelledby="needs-shift"
                className="flex flex-col gap-2"
              >
                <h3 id="needs-shift" className="font-heading">
                  {t("pool.needsShift")}
                </h3>
                <ul className="flex flex-col gap-2">
                  {needsShift.map(renderMember)}
                </ul>
              </section>
            )}
            <section
              aria-labelledby="everyone-else"
              className="flex flex-col gap-2"
            >
              {needsShift.length > 0 && (
                <h3 id="everyone-else" className="font-heading">
                  {t("pool.others")}
                </h3>
              )}
              <ul className="flex flex-col gap-2">
                {visiblePool.length === 0 && (
                  <li className="text-foreground-muted">{t("pool.empty")}</li>
                )}
                {others.map(renderMember)}
              </ul>
            </section>
          </div>
        </aside>
      </div>
    </div>
  )
}

// Matches xl:top-24 on the pool, below the site's sticky header.
const STICKY_TOP = 96
const BOTTOM_GAP = 16
// Below this the list would be too short to use; the pool then scrolls with the page.
const MIN_POOL_HEIGHT = 420

/**
 * The height that keeps the pool beside the board fully on screen: from where
 * it is now down to the bottom of the window. Measured again on scroll, so once
 * the pool sticks below the header it fills the window. Only when the pool is
 * beside the board (xl); below that it keeps its fixed height.
 */
function useFitToScreen(ref: RefObject<HTMLElement | null>): number | null {
  const [height, setHeight] = useState<number | null>(null)
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 80rem)")
    function measure() {
      const element = ref.current
      if (!element || !wide.matches) {
        setHeight(null)
        return
      }
      // The grid the pool sits in, not the pool: once stuck, the pool's own top
      // is where it sticks, not where it starts.
      const start = element.parentElement ?? element
      const top = Math.max(STICKY_TOP, start.getBoundingClientRect().top)
      const room = window.innerHeight - BOTTOM_GAP
      setHeight(
        Math.round(
          Math.min(room - STICKY_TOP, Math.max(MIN_POOL_HEIGHT, room - top)),
        ),
      )
    }
    measure()
    let frame = 0
    function onScroll() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    // Alerts and counters above the board move the pool when they come and go.
    const observer = new ResizeObserver(measure)
    observer.observe(document.body)
    window.addEventListener("resize", measure)
    wide.addEventListener("change", measure)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onScroll)
      observer.disconnect()
      window.removeEventListener("resize", measure)
      wide.removeEventListener("change", measure)
    }
  }, [ref])
  return height
}

const STATUS_BORDER = {
  full: "border-success",
  missing: "border-destructive",
  cancelled: "",
}

/** What a shift still needs, or that it is full, as a strip on top of its card. */
function ShiftStrip({ shift }: { shift: BoardShift }) {
  const t = useTranslations("Skiftlista")
  const locale = useLocale()
  const status = shiftStatus(shift)
  if (status.state === "cancelled") return null
  return (
    <div
      className={cn(
        "-mx-2 -mt-2 rounded-t-base px-2 py-1 font-heading text-xs",
        status.state === "full"
          ? "bg-success/15 text-success"
          : "bg-destructive/10 text-destructive",
      )}
    >
      {status.state === "full"
        ? `✓ ${t("board.status.full")}`
        : t("board.status.missing", {
            list: new Intl.ListFormat(locale, { type: "conjunction" }).format(
              status.missing.map(([kind, count]) =>
                t.has(`board.status.kinds.${kind}`)
                  ? t(`board.status.kinds.${kind}`, { count })
                  : `${count} ${t(`kinds.${kind}`)}`,
              ),
            ),
          })}
    </div>
  )
}

const MARK_DOT = {
  missing: "bg-destructive",
  asking: "bg-secondary",
  full: "bg-success",
  none: "bg-transparent",
}

/**
 * The board on a phone: a week strip with a mark per day, and that day's
 * shifts as cards. Free places get «Sett inn»; the week's actions stay on a PC.
 */
function PhoneDay({
  week,
  day,
  pending,
  onDay,
  onInsert,
  onPerson,
  onReport,
}: {
  week: BoardWeek
  day: string
  pending: boolean
  onDay: (day: string) => void
  onInsert: (place: BoardPlace, shift: BoardShift) => void
  onPerson: (volunteerId: number) => void
  onReport: () => void
}) {
  const t = useTranslations("Skiftlista")
  const locale = useLocale()
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  })
  const shifts = week.shifts.filter(s => osloDay(s.starts_at) === day)
  return (
    <div className="flex flex-col gap-3 md:hidden">
      <div className="grid grid-cols-7 gap-1">
        {weekDays(week.week_start).map(d => {
          const mark = dayMark(week.shifts, d)
          const name = weekday.format(new Date(`${d}T12:00:00Z`))
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              aria-label={`${name} ${Number(d.slice(8))}: ${t(`phone.mark.${mark}`)}`}
              onClick={() => onDay(d)}
              className={cn(
                "flex flex-col items-center rounded-base py-1 text-xs text-foreground-muted",
                d === day && "bg-secondary text-secondary-foreground",
              )}
            >
              {name}
              <span className="font-heading text-base text-foreground">
                {Number(d.slice(8))}
              </span>
              <span
                aria-hidden
                className={cn("mt-0.5 size-1.5 rounded-full", MARK_DOT[mark])}
              />
            </button>
          )
        })}
      </div>
      {shifts.length === 0 ? (
        <p className="text-foreground-muted">{t("phone.noShifts")}</p>
      ) : (
        shifts.map(shift => (
          <div
            key={shift.shift_id}
            className={cn(
              card,
              "flex flex-col gap-2 p-2",
              { "opacity-60": shift.cancelled },
              STATUS_BORDER[shiftStatus(shift).state],
            )}
          >
            <ShiftStrip shift={shift} />
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-heading">{shift.title}</span>
              <span className="text-sm text-foreground-muted">
                {osloTime(shift.starts_at)}–{osloTime(shift.ends_at)}
              </span>
            </div>
            {shift.cancelled && (
              <Tag variant="outline">{t("board.cancelled")}</Tag>
            )}
            {!shift.cancelled && shift.requested_by.length > 0 && (
              <p className="text-xs font-heading text-secondary-foreground">
                {t("phone.asking", { count: shift.requested_by.length })}
              </p>
            )}
            <ul className="flex flex-col">
              {shift.places.map(free => {
                const absent = absentOn(free)
                return (
                  <li
                    key={free.place_id}
                    className="flex items-start gap-2 border-t border-border py-1.5 text-sm first:border-t-0"
                  >
                    <span className="w-20 shrink-0 pt-0.5 text-xs uppercase tracking-widest text-foreground-muted">
                      {t(`kinds.${free.place_kind}`)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      {free.placements.map(p => (
                        <button
                          key={p.placement_id}
                          type="button"
                          disabled={pending}
                          onClick={() => onPerson(p.volunteer_id)}
                          className="flex w-fit items-baseline gap-1 text-left"
                        >
                          <span
                            className={cn(
                              p.absent && "text-foreground-muted line-through",
                            )}
                          >
                            {p.name}
                          </span>
                          {p.absent && (
                            <span className="text-xs text-destructive">
                              {t("phone.absent")}
                            </span>
                          )}
                        </button>
                      ))}
                      {isFree(free) && !shift.cancelled && (
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-heading text-destructive">
                            {absent.length > 0
                              ? t("phone.replaces", { name: absent.join(", ") })
                              : t("phone.free")}
                          </span>
                          <Button
                            disabled={pending}
                            onClick={() => onInsert(free, shift)}
                            size="sm"
                            variant="neutral"
                          >
                            {t("phone.insert")}
                          </Button>
                        </span>
                      )}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
      <p className="text-center text-xs text-foreground-muted">
        {t("phone.pcOnly")}
      </p>
      <Button
        // Red border, so testers find it.
        className="self-center border-destructive"
        onClick={onReport}
        size="sm"
        variant="neutral"
      >
        {t("actions.reportBug")}
      </Button>
    </div>
  )
}

/**
 * On a phone: everyone for one free place, in the same order and sections as
 * the pool on a PC (who asked, then the engine's choice, then by answer); a
 * tap puts them in.
 */
function PhoneSheet({
  selected,
  needsShift,
  others,
  asking,
  suggested,
  search,
  error,
  pending,
  onSearch,
  onPick,
  onClose,
}: {
  selected: Selected
  needsShift: PoolMember[]
  others: PoolMember[]
  asking: Set<number>
  suggested: number | null
  search: string
  error: string | null
  pending: boolean
  onSearch: (search: string) => void
  onPick: (volunteerId: number) => void
  onClose: () => void
}) {
  const t = useTranslations("Skiftlista")
  const locale = useLocale()
  const { shift, place } = selected
  const when = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Oslo",
  }).format(new Date(shift.starts_at))
  const sections = [
    ["needsShift", needsShift],
    ["others", others],
  ] as const

  function row(m: PoolMember) {
    const answer = m.wishes[String(shift.shift_id)]
    return (
      <li key={m.volunteer_id}>
        <button
          type="button"
          disabled={pending}
          onClick={() => onPick(m.volunteer_id)}
          className={cn(
            "flex w-full items-start justify-between gap-2 border-b border-border py-2 text-left",
            (answer === "cannot" || m.week_off) && "text-foreground-muted",
          )}
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-1">
              <span className="mr-0.5 font-heading">{m.name}</span>
              <QualificationMarks member={m} />
            </span>
            <span className="flex flex-wrap items-center gap-1 text-xs text-foreground-muted">
              {asking.has(m.volunteer_id) && (
                <Tag
                  className="text-xs normal-case tracking-normal"
                  variant="outline"
                >
                  {t("pool.requested")}
                </Tag>
              )}
              {suggested === m.volunteer_id && (
                <Tag
                  className="text-xs normal-case tracking-normal"
                  variant="outline"
                >
                  {t("pool.suggestedHere")}
                </Tag>
              )}
              {m.week_off
                ? t("pool.weekOff")
                : t("pool.shiftsThisWeek", { count: m.shifts_this_week })}
            </span>
          </span>
          {/* No «Ikke svart» for someone not expected to answer here. */}
          {(answer || m.answer_status !== "not_expected") && (
            <Tag
              className="shrink-0 whitespace-nowrap normal-case tracking-normal"
              variant={
                answer === "cannot"
                  ? "destructive"
                  : answer === "want"
                    ? "success"
                    : "outline"
              }
            >
              {t(`wish.${answer ?? "none"}`)}
            </Tag>
          )}
        </button>
      </li>
    )
  }

  return (
    <dialog
      open
      aria-labelledby="phone-sheet-title"
      className="fixed inset-0 z-50 m-0 flex h-dvh max-h-none w-full max-w-none flex-col gap-3 overflow-y-auto border-0 bg-background p-4 text-foreground md:hidden"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="phone-sheet-title" className="font-heading text-lg">
          {t(`kinds.${place.place_kind}`)} · {when} ·{" "}
          {osloTime(shift.starts_at)}–{osloTime(shift.ends_at)}
        </h2>
        <button
          type="button"
          aria-label={t("phone.close")}
          onClick={onClose}
          className="rounded-sm p-1 text-foreground-muted hover:text-foreground"
        >
          <X aria-hidden className="size-5" />
        </button>
      </div>
      <Input
        aria-label={t("pool.search")}
        onChange={event => onSearch(event.target.value)}
        placeholder={t("pool.search")}
        value={search}
      />
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {needsShift.length + others.length === 0 && (
        <p className="text-foreground-muted">{t("pool.empty")}</p>
      )}
      {sections.map(
        ([key, members]) =>
          members.length > 0 && (
            <section key={key} aria-labelledby={`phone-${key}`}>
              {/* As on a PC: the headings only when someone needs a shift. */}
              {needsShift.length > 0 && (
                <h3
                  id={`phone-${key}`}
                  className="mb-1 font-heading text-sm text-foreground-muted"
                >
                  {t(`pool.${key}`)}
                </h3>
              )}
              <ul>{members.map(row)}</ul>
            </section>
          ),
      )}
      <p className="text-center text-xs text-foreground-muted">
        {t("phone.tapToInsert")}
      </p>
    </dialog>
  )
}

/** A row's cards span its lines: the time, one line per place, then warnings. */
function lineSpan(slots: string[] | null) {
  return slots ? { gridRow: `span ${slots.length + 2}` } : undefined
}

function RowCells({
  title,
  days,
  cells,
  slots,
  activeDay,
  children,
}: {
  title: string
  days: string[]
  cells: BoardShift[][]
  // With lines, the same place sits on the same line every day (CSS subgrid).
  slots: string[] | null
  activeDay: string | null
  children: (shift: BoardShift, slots: string[] | null) => ReactNode
}) {
  return (
    <>
      {/* The row's name as a heading across the days, so the days get the width. */}
      <div className="col-span-full pt-3 font-heading text-lg">{title}</div>
      {days.map((day, i) => (
        <div
          key={`${title}-${day}`}
          style={lineSpan(slots)}
          className={cn(
            "rounded-base",
            slots ? "grid grid-rows-subgrid" : "flex flex-col gap-2",
            {
              "bg-secondary/30 outline-4 outline-secondary/30":
                day === activeDay,
            },
          )}
        >
          {cells[i].map(shift =>
            slots ? (
              <Fragment key={shift.shift_id}>{children(shift, slots)}</Fragment>
            ) : (
              <div key={shift.shift_id}>{children(shift, null)}</div>
            ),
          )}
        </div>
      ))}
    </>
  )
}

/** "Lærer opp nye" and "Lærer opp skiftledere", for the approved. On from the start. */
/** The kinds an approved skiftleder trains for: new members (if an approved skjenker) and skiftledere. */
function trainerKinds(member: PoolMember): ("skjenker" | "skiftleder")[] {
  if (member.qualifications.skiftleder !== "approved") return []
  return (["skjenker", "skiftleder"] as const).filter(
    kind => member.qualifications[kind] === "approved",
  )
}

const markClass = "rounded-sm px-1 font-heading text-[11px] leading-4"

/** Short tags on the name line: what someone may stand as here, and whom they train. */
function QualificationMarks({ member }: { member: PoolMember }) {
  const t = useTranslations("Skiftlista")
  return (
    <>
      {QUALIFICATION_KINDS.map(kind => {
        const status = member.qualifications[kind]
        if (!status) return null
        return (
          <span
            key={kind}
            title={`${t(`kinds.${kind}`)}: ${t(`qualifications.${status}`)}`}
            className={cn(
              markClass,
              status === "approved"
                ? "bg-[var(--navy-100)] text-[var(--navy-900)]"
                : "border border-dashed border-border text-foreground-muted",
            )}
          >
            {t(`kindsShort.${kind}`)}
          </span>
        )
      })}
      {trainerKinds(member)
        .filter(kind => member.trains.includes(kind))
        .map(kind => (
          <span
            key={`trains-${kind}`}
            title={
              kind === "skjenker"
                ? t("pool.trainsNew")
                : t("pool.trainsSkiftleder")
            }
            className={cn(
              markClass,
              "inline-flex items-center gap-0.5 bg-[var(--green-100)] text-[var(--green-900)]",
            )}
          >
            <GraduationCap aria-hidden className="size-3" />
            {kind === "skjenker"
              ? t("pool.trainsNewShort")
              : t("kindsShort.skiftleder")}
          </span>
        ))}
    </>
  )
}

/** An on/off switch with its label on the left; a checkbox underneath. */
function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  label: string
  onChange: (on: boolean) => void
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      {label}
      <input
        checked={checked}
        className="peer sr-only"
        disabled={disabled}
        aria-checked={checked}
        onChange={event => onChange(event.target.checked)}
        role="switch"
        type="checkbox"
      />
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full border-2 border-border bg-muted transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-3 after:rounded-full after:bg-background after:transition-transform peer-checked:bg-success peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-border peer-disabled:opacity-50"
      />
    </label>
  )
}

/**
 * "Meld feil eller forslag": sent through the website's /api/feedback, which forwards it to
 * Kvarteret Personal, which makes a Linear issue, as the site's other
 * feedback does.
 */
const dialogClass =
  "m-auto w-full max-w-md rounded-sm border-2 border-border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/50"

/** A modal <dialog>, opened when it mounts, like the booking form's terms. */
function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    // Escape closes the dialog; tell the board.
    dialog?.addEventListener("close", onClose)
    return () => dialog?.removeEventListener("close", onClose)
  }, [onClose])
  return ref
}

/** Asks the leader before placing someone the rules would refuse. */
function ConfirmPlacement({
  name,
  reasons,
  onConfirm,
  onCancel,
}: {
  name: string
  reasons: string[]
  onConfirm: () => void
  onCancel: () => void
}) {
  const t = useTranslations("Skiftlista.confirm")
  const ref = useModal(onCancel)
  return (
    <dialog aria-labelledby="confirm-title" className={dialogClass} ref={ref}>
      <div className="flex flex-col gap-4 p-6">
        <h2 id="confirm-title" className="font-heading text-xl">
          {t("title")}
        </h2>
        <p>{t("intro", { name })}</p>
        <ul className="list-disc pl-5">
          {reasons.map(reason => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        <p className="text-sm text-foreground-muted">{t("after")}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onCancel} size="sm" variant="neutral">
            {t("cancel")}
          </Button>
          <Button autoFocus onClick={onConfirm} size="sm">
            {t("ok")}
          </Button>
        </div>
      </div>
    </dialog>
  )
}

/**
 * Asked when a draft week with free places is published: show the engine's
 * suggestions first, or, when they are on screen, accept them and publish.
 */
function PublishQuestion({
  free,
  count,
  shown,
  onShow,
  onAccept,
  onPublish,
  onCancel,
}: {
  free: number
  count: number
  shown: boolean
  onShow: () => void
  onAccept: () => void
  onPublish: () => void
  onCancel: () => void
}) {
  const t = useTranslations("Skiftlista.publishAsk")
  const ref = useModal(onCancel)
  return (
    <dialog
      aria-labelledby="publish-ask-title"
      className={dialogClass}
      ref={ref}
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="publish-ask-title" className="font-heading text-xl">
          {t("title")}
        </h2>
        <p>
          {t("free", { count: free })} {t("suggestions", { count })}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onCancel} size="sm" variant="neutral">
            {t("cancel")}
          </Button>
          <Button onClick={onPublish} size="sm" variant="neutral">
            {t("without")}
          </Button>
          <Button autoFocus onClick={shown ? onAccept : onShow} size="sm">
            {shown ? t("accept") : t("show")}
          </Button>
        </div>
      </div>
    </dialog>
  )
}

type QualificationChoice = "none" | "in_training" | "approved"
const QUALIFICATION_KINDS = ["skiftleder", "skjenker", "kokk"] as const

/**
 * Gives, approves or removes a qualification on this bar, without a verv and
 * so without penguin points: for example kokk for someone who was a chef and
 * now works in a bar.
 */
function QualificationsDialog({
  member,
  disabled,
  error,
  onWeek,
  onChange,
  onTrains,
  groups,
  onWorkBars,
  onClose,
}: {
  member: PoolMember
  groups: ShiftGroup[]
  onWorkBars: (groupIds: number[]) => void
  disabled: boolean
  // What went wrong with the last change, shown in the dialog.
  error: string | null
  onWeek: (patch: { off?: boolean; note?: string | null }) => void
  onChange: (
    kind: (typeof QUALIFICATION_KINDS)[number],
    status: QualificationChoice,
  ) => void
  onTrains: (kind: "skjenker" | "skiftleder", on: boolean) => void
  onClose: () => void
}) {
  const t = useTranslations("Skiftlista")
  const ref = useModal(onClose)
  const [note, setNote] = useState(member.week_note ?? "")
  const noteId = useId()
  const trains = trainerKinds(member)
  // Only for a board member.
  const workBars = member.work_bars

  function kindRow(kind: (typeof QUALIFICATION_KINDS)[number]) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={`q-${kind}`} className="font-heading">
          {t(`kinds.${kind}`)}
        </span>
        <SegmentedControl<QualificationChoice>
          aria-labelledby={`q-${kind}`}
          onValueChange={value => {
            if (!disabled) onChange(kind, value)
          }}
          options={(["none", "in_training", "approved"] as const).map(
            value => ({
              value,
              label: t(`qualifications.${value}`),
              disabled,
            }),
          )}
          value={member.qualifications[kind] ?? "none"}
        />
      </div>
    )
  }

  return (
    <dialog
      aria-labelledby="qualifications-title"
      className={dialogClass}
      ref={ref}
    >
      <div className="flex flex-col gap-3 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="qualifications-title" className="font-heading text-xl">
              {member.name}
            </h2>
            <p className="text-sm text-foreground-muted">
              {member.week_off
                ? t("pool.weekOff")
                : t("pool.shiftsThisWeek", { count: member.shifts_this_week })}
            </p>
          </div>
          <button
            type="button"
            aria-label={t("qualifications.close")}
            onClick={onClose}
            className="rounded-sm p-1 text-foreground-muted hover:text-foreground"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <h3 className="font-heading">{t("qualifications.heading")}</h3>
        <p className="text-sm text-foreground-muted">
          {t("qualifications.intro")}
        </p>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {kindRow("skiftleder")}
        {/* Only an approved skiftleder trains others. */}
        {trains.length > 0 && (
          <div className="flex flex-col gap-2 border-l-2 border-success pl-3">
            {trains.map(kind => (
              <Switch
                key={kind}
                checked={member.trains.includes(kind)}
                disabled={disabled}
                label={
                  kind === "skjenker"
                    ? t("pool.trainsNew")
                    : t("pool.trainsSkiftleder")
                }
                onChange={on => onTrains(kind, on)}
              />
            ))}
          </div>
        )}
        {kindRow("skjenker")}
        <div className="border-t-2 border-border pt-3">{kindRow("kokk")}</div>
        {workBars !== null && (
          <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
            <h3 className="font-heading">{t("workBars.heading")}</h3>
            <p className="text-sm text-foreground-muted">
              {t("workBars.intro")}
            </p>
            {groups.map(group => (
              <Switch
                checked={workBars.includes(group.group_id)}
                disabled={disabled}
                key={group.group_id}
                label={group.name}
                onChange={on =>
                  onWorkBars(
                    on
                      ? [...workBars, group.group_id]
                      : workBars.filter(id => id !== group.group_id),
                  )
                }
              />
            ))}
          </div>
        )}
        <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
          <h3 className="font-heading">{t("weekPanel.heading")}</h3>
          <Switch
            checked={member.week_off}
            disabled={disabled}
            label={t("weekPanel.off")}
            onChange={off => onWeek({ off })}
          />
          <label className="flex flex-col gap-1" htmlFor={noteId}>
            <span className="text-sm">{t("weekPanel.note")}</span>
            <Textarea
              id={noteId}
              maxLength={500}
              onChange={event => setNote(event.target.value)}
              rows={2}
              value={note}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              disabled={disabled || note === (member.week_note ?? "")}
              onClick={() => onWeek({ note: note.trim() === "" ? null : note })}
              size="sm"
              variant="neutral"
            >
              {t("weekPanel.saveNote")}
            </Button>
            <Button onClick={onClose} size="sm" variant="neutral">
              {t("qualifications.close")}
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

/** Arrive and leave times for one person on a shift, for sharing a place. */
function PlacementTimes({
  from,
  to,
  starts,
  ends,
  disabled,
  onSave,
  onCancel,
}: {
  from: string
  to: string
  starts: string
  ends: string
  disabled: boolean
  onSave: (from: string, to: string) => void
  onCancel: () => void
}) {
  const t = useTranslations("Skiftlista.times")
  const [arrives, setArrives] = useState(from)
  const [leaves, setLeaves] = useState(to)
  const id = useId()
  return (
    <div className="flex w-full flex-col gap-2 rounded-base border border-border p-2">
      <label
        className="flex items-center justify-between gap-2 text-xs"
        htmlFor={`${id}-from`}
      >
        {t("from")}
        <Input
          id={`${id}-from`}
          className="w-24"
          onChange={event => setArrives(event.target.value)}
          type="time"
          value={arrives}
        />
      </label>
      <label
        className="flex items-center justify-between gap-2 text-xs"
        htmlFor={`${id}-to`}
      >
        {t("to")}
        <Input
          id={`${id}-to`}
          className="w-24"
          onChange={event => setLeaves(event.target.value)}
          type="time"
          value={leaves}
        />
      </label>
      <div className="flex flex-wrap gap-1">
        <Button
          disabled={disabled}
          onClick={() => onSave(arrives, leaves)}
          size="sm"
        >
          {t("save")}
        </Button>
        <Button
          disabled={disabled}
          onClick={() => onSave(starts, ends)}
          size="sm"
          variant="neutral"
        >
          {t("whole")}
        </Button>
        <Button onClick={onCancel} size="sm" variant="neutral">
          {t("cancel")}
        </Button>
      </div>
    </div>
  )
}

function ReportProblem({ page, onDone }: { page: string; onDone: () => void }) {
  const t = useTranslations("Skiftlista.report")
  const [kind, setKind] = useState<"bug" | "feature">("bug")
  const [message, setMessage] = useState("")
  const [state, setState] = useState<
    "idle" | "sending" | "sent" | "failed" | "empty"
  >("idle")

  async function send() {
    if (!message.trim()) {
      setState("empty")
      return
    }
    setState("sending")
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          type: kind,
          page: `skiftlista ${page}`,
        }),
      })
      setState(response.ok ? "sent" : "failed")
      if (response.ok) setMessage("")
    } catch {
      setState("failed")
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-base border-2 border-destructive bg-card p-4">
      <p className="font-heading" id="skiftlista-report-kind">
        {t("kindLabel")}
      </p>
      <SegmentedControl<"bug" | "feature">
        aria-labelledby="skiftlista-report-kind"
        onValueChange={value => {
          setKind(value)
          if (state === "sent") setState("idle")
        }}
        options={[
          { value: "bug", label: t("kindBug") },
          { value: "feature", label: t("kindIdea") },
        ]}
        value={kind}
      />
      <label className="font-heading" htmlFor="skiftlista-report">
        {kind === "bug" ? t("label") : t("ideaLabel")}
      </label>
      <Textarea
        id="skiftlista-report"
        aria-invalid={state === "empty"}
        onChange={event => {
          setMessage(event.target.value)
          if (state === "empty") setState("idle")
        }}
        placeholder={kind === "bug" ? t("placeholder") : t("ideaPlaceholder")}
        rows={4}
        value={message}
      />
      {state === "empty" && (
        <p className="text-sm text-destructive">{t("empty")}</p>
      )}
      {state === "sent" && <p aria-live="polite">{t("sent")}</p>}
      {state === "failed" && (
        <p className="text-sm text-destructive" role="alert">
          {t("failed")}
        </p>
      )}
      <div className="flex gap-2">
        <Button disabled={state === "sending"} onClick={send} size="sm">
          {t("send")}
        </Button>
        <Button onClick={onDone} size="sm" variant="neutral">
          {t("close")}
        </Button>
      </div>
    </div>
  )
}
