import { ChevronLeft, ChevronRight } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"

import { selectionControlVariants } from "@/components/ui/selection-control"
import { Tag } from "@/components/ui/tag"
import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { addDays, isoWeekNumber } from "../domain/board"
import type { BoardWeek, ShiftGroup } from "../domain/types"

function href(groupId: number, week: string) {
  return `/skiftlista?bar=${groupId}&uke=${week}`
}

/** The groups, the week's number and state, and the way to other weeks. */
export async function WeekHeader({
  groups,
  group,
  week,
  answered,
  poolSize,
}: {
  groups: { group_id: number; name: string }[]
  group: ShiftGroup
  week: BoardWeek
  answered: number
  poolSize: number
}) {
  const t = await getTranslations("Skiftlista.header")
  const format = await getFormatter()
  const first = new Date(`${week.week_start}T12:00:00Z`)
  const last = new Date(`${addDays(week.week_start, 6)}T12:00:00Z`)
  const range = format.dateTimeRange(first, last, {
    day: "numeric",
    month: "long",
  })
  return (
    <header className="flex flex-col gap-6 pt-4 sm:pt-8">
      <nav aria-label={t("groups")} className="flex flex-wrap gap-2">
        {groups.map(g => (
          <Link
            key={g.group_id}
            href={href(g.group_id, week.week_start)}
            aria-current={g.group_id === group.group_id ? "page" : undefined}
            className={cn(
              selectionControlVariants({
                selected: g.group_id === group.group_id,
              }),
              "rounded-full px-5",
            )}
          >
            {g.name}
          </Link>
        ))}
      </nav>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-5xl leading-[1.04] tracking-[-0.045em] [font-family:var(--font-display)] sm:text-6xl">
              {t("week", { number: isoWeekNumber(week.week_start) })}
            </h1>
            <Tag variant={week.state === "published" ? "success" : "outline"}>
              {week.state === "published" ? t("published") : t("draft")}
            </Tag>
            {week.state === "published" && week.changed_after_publish_at && (
              <Tag variant="warning">{t("changedAfterPublish")}</Tag>
            )}
          </div>
          <p className="text-foreground-muted">
            {range} · {t("answered", { answered, total: poolSize })}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={href(group.group_id, addDays(week.week_start, -7))}
            aria-label={t("previousWeek")}
            className={selectionControlVariants({
              selected: false,
              size: "square",
            })}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Link>
          <Link
            href={href(group.group_id, addDays(week.week_start, 7))}
            aria-label={t("nextWeek")}
            className={selectionControlVariants({
              selected: false,
              size: "square",
            })}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </Link>
        </div>
      </div>
    </header>
  )
}
