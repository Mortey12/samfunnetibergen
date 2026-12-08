import Image from "next/image"
import { getTranslations } from "next-intl/server"

import { LanguageSwitcher } from "@/components/navbar/LanguageSwitcher"
import { skiftlistaDemo } from "@/lib/skiftlista-demo"
import { cn } from "@/lib/utils"
import { logOut } from "../actions/session"
import { meSchema } from "../domain/types"
import { callShifts, personalPageUrl } from "../server/personal"

// Personal's own pages, as in its top bar (layouts/base.html in Personal):
// everyone's first, then the admins'.
const PERSONAL_PAGES = [
  { key: "overview", path: "/", admin: false },
  { key: "volunteers", path: "/volunteers", admin: false },
  { key: "groups", path: "/groups", admin: false },
  { key: "courses", path: "/courses", admin: false },
  { key: "spotify", path: "/spotify/now-playing", admin: true },
  { key: "adminAccounts", path: "/admin-accounts", admin: true },
  { key: "agent", path: "/agent", admin: true },
  { key: "email", path: "/email-deliveries", admin: true },
] as const

// Personal hides these in the demo too.
const NOT_IN_DEMO: readonly string[] = ["spotify", "agent"]

const pill =
  "inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium whitespace-nowrap no-underline"
const link = cn(pill, "bg-primary/10 text-foreground hover:bg-[#e2d0b3]")

/** Personal's top bar, so the shift list reads as one of Personal's pages. */
export async function InternalHeader() {
  const t = await getTranslations("Skiftlista.topBar")
  // Without an answer the bar keeps the links everyone has; the page itself
  // sends a leader without a session to the login.
  const answer = await callShifts("/me", meSchema)
  const me = answer.ok ? answer.data : null
  return (
    <header className="sticky top-0 z-30 bg-card/95 text-foreground shadow-[0_18px_42px_-32px_rgba(245,75,75,0.2)] backdrop-blur-sm">
      <div className="mx-auto max-w-screen-2xl px-4 py-4 lg:px-7 lg:py-5">
        <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(18rem,1fr)_auto_minmax(18rem,1fr)] xl:items-center xl:gap-6">
          <a
            className="inline-flex min-w-0 items-center gap-4 text-foreground no-underline"
            href={personalPageUrl("/")}
          >
            <Image
              alt=""
              className="size-11 shrink-0 object-contain lg:size-12"
              height={48}
              src="/images/internbevis-header.png"
              width={48}
            />
            <span className="truncate text-xs font-medium tracking-[0.28em] uppercase sm:text-sm lg:text-base">
              Det Akademiske Kvarter
            </span>
          </a>
          <nav
            aria-label={t("label")}
            className="flex min-w-0 items-center justify-start gap-3 overflow-x-auto xl:justify-center"
          >
            {PERSONAL_PAGES.filter(
              page =>
                (!page.admin || me?.admin) &&
                !(skiftlistaDemo() && NOT_IN_DEMO.includes(page.key)),
            ).map(page => (
              <a
                className={link}
                href={personalPageUrl(page.path)}
                key={page.key}
              >
                {t(page.key)}
              </a>
            ))}
            <span
              aria-current="page"
              className={cn(
                pill,
                "bg-primary text-primary-foreground shadow-[0_14px_28px_-18px_rgba(245,75,75,0.55)]",
              )}
            >
              {t("skiftlista")}
            </span>
          </nav>
          {me ? (
            <div className="flex flex-wrap items-center justify-start gap-3 xl:justify-end">
              {/* The website's own switch: the rest of Personal is in Norwegian only. */}
              <LanguageSwitcher />
              <a className={link} href={personalPageUrl("/my-account")}>
                {me.name}
              </a>
              {me.manages && (
                <a
                  className={cn(link, "gap-2")}
                  href={personalPageUrl("/volunteer-applications")}
                >
                  <span>{t("applications")}</span>
                  {me.pending_applications > 0 && (
                    <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-[var(--navy-700)] px-2 py-0.5 text-xs font-semibold text-card">
                      {me.pending_applications}
                    </span>
                  )}
                </a>
              )}
              <form action={logOut}>
                <button
                  className={cn(
                    pill,
                    "cursor-pointer justify-center bg-[var(--gold-200)] text-foreground shadow-[0_16px_32px_-24px_rgba(35,43,72,0.26)] transition hover:bg-[var(--gold-300)]",
                  )}
                  type="submit"
                >
                  {t("logOut")}
                </button>
              </form>
            </div>
          ) : (
            <div className="flex justify-start xl:justify-end">
              <LanguageSwitcher />
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
