import type { Metadata } from "next"
import { cookies } from "next/headers"
import { getTranslations } from "next-intl/server"

import { Board } from "@/features/skiftlista/components/Board"
import { SkiftlistaNotice } from "@/features/skiftlista/components/SkiftlistaNotice"
import { WeekHeader } from "@/features/skiftlista/components/WeekHeader"
import {
  localizeTitles,
  parseWeek,
  summarize,
} from "@/features/skiftlista/domain/board"
import { loadBoard } from "@/features/skiftlista/server/board"
import { activateRequestLocale, resolvePageLocale } from "@/lib/app-locale"
import { getOsloDateString } from "@/lib/sanity/fetch/shared"

// The board is per leader and checked against Personal on every request.
export const dynamic = "force-dynamic"

type PageProps = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{
    bar?: string | string[]
    uke?: string | string[]
    forslag?: string | string[]
  }>
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const locale = await resolvePageLocale(params)
  const t = await getTranslations({ locale, namespace: "Skiftlista" })
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false, nocache: true },
  }
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

export default async function SkiftlistaPage({
  params,
  searchParams,
}: PageProps) {
  const locale = await resolvePageLocale(params)
  activateRequestLocale(locale)
  const search = await searchParams
  const today = getOsloDateString()
  const groupId = Number(first(search.bar))
  const lastUsed = Number((await cookies()).get("skiftlista_bar")?.value)
  const load = await loadBoard({
    groupId: Number.isInteger(groupId) && groupId > 0 ? groupId : null,
    lastUsed: Number.isInteger(lastUsed) && lastUsed > 0 ? lastUsed : null,
    week: parseWeek(search.uke, today),
    withSuggestions: first(search.forslag) === "1",
  })

  if (load.status !== "ready") return <SkiftlistaNotice kind={load.status} />

  // Shift titles in English on the English page, where the bar has given them.
  const week = localizeTitles(load.week, locale)
  const summary = summarize(week, load.pool)
  return (
    <div className="flex w-full flex-col gap-10 pb-12">
      <WeekHeader
        answered={summary.answered}
        group={load.group}
        groups={load.groups}
        poolSize={summary.poolSize}
        week={week}
      />
      <Board
        groups={load.groups}
        pool={load.pool}
        hints={load.hints}
        suggestions={load.suggestions}
        today={today}
        week={week}
      />
    </div>
  )
}
