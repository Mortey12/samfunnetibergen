import { CalendarDays, LogIn } from "lucide-react"
import { getTranslations } from "next-intl/server"

import { Button } from "@/components/ui/button"
import { personalLoginUrl } from "../server/personal"

type NoticeKind = "login-required" | "forbidden" | "no-groups" | "unavailable"

const KEYS: Record<NoticeKind, string> = {
  "login-required": "login",
  forbidden: "forbidden",
  "no-groups": "noGroups",
  unavailable: "unavailable",
}

/** What the page shows instead of the board, like the statistics page. */
export async function SkiftlistaNotice({ kind }: { kind: NoticeKind }) {
  const t = await getTranslations("Skiftlista.notice")
  const key = KEYS[kind]
  return (
    <section className="flex max-w-3xl flex-col gap-8 py-12 sm:py-20">
      <span className="grid size-14 place-items-center rounded-full bg-secondary-50 text-primary">
        <CalendarDays aria-hidden="true" className="size-7" />
      </span>
      <h1 className="font-heading text-5xl leading-[1.04] tracking-[-0.045em] [font-family:var(--font-display)] sm:text-6xl">
        {t(`${key}Title`)}
      </h1>
      <p className="text-xl leading-8 text-foreground-muted">
        {t(`${key}Body`)}
      </p>
      {kind === "login-required" && (
        <Button
          className="w-fit"
          render={<a href={personalLoginUrl()} />}
          size="lg"
        >
          <LogIn aria-hidden="true" />
          {t("loginButton")}
        </Button>
      )}
    </section>
  )
}
