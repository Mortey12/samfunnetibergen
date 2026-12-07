"use client"

import { Check, Link } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { type DayLink, dayLinkPath } from "../domain/dayLink"

// Copies a link to the bar's free places on the day, for asking in Slack who can take one.
export function DayLinkButton({ link }: { link: DayLink }) {
  const t = useTranslations("Skiftlista")
  const [copied, setCopied] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  // Only shown after a leader picks a day, so it is never rendered on the server.
  const url = new URL(dayLinkPath(link), window.location.origin).toString()

  return (
    <div className="flex flex-col gap-2">
      <Button
        size="sm"
        variant="neutral"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setCopied(url)
            setFailed(null)
          } catch {
            setFailed(url)
          }
        }}
      >
        {copied === url ? <Check aria-hidden /> : <Link aria-hidden />}
        {copied === url ? t("pool.dayLinkCopied") : t("pool.copyDayLink")}
      </Button>
      {failed === url && (
        <Input
          aria-label={t("pool.copyDayLink")}
          onFocus={event => event.target.select()}
          readOnly
          value={url}
        />
      )}
    </div>
  )
}
