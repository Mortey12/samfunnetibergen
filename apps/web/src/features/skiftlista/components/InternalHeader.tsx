import Image from "next/image"
import { getTranslations } from "next-intl/server"

import { cn } from "@/lib/utils"
import { personalPageUrl } from "../server/personal"

// Personal's own pages, as in its top bar (layouts/base.html in Personal).
const PERSONAL_PAGES = [
  { key: "overview", path: "/" },
  { key: "volunteers", path: "/volunteers" },
  { key: "groups", path: "/groups" },
  { key: "courses", path: "/courses" },
] as const

const pill =
  "inline-flex min-h-11 items-center rounded-full px-5 text-sm font-medium whitespace-nowrap no-underline"

/** Personal's top bar, so the shift list reads as one of Personal's pages. */
export async function InternalHeader() {
  const t = await getTranslations("Skiftlista.topBar")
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
            {PERSONAL_PAGES.map(page => (
              <a
                className={cn(
                  pill,
                  "bg-primary/10 text-foreground hover:bg-[#e2d0b3]",
                )}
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
          <div aria-hidden="true" className="hidden xl:block" />
        </div>
      </div>
    </header>
  )
}
