import { NextIntlClientProvider } from "next-intl"
import { getMessages } from "next-intl/server"
import { Providers } from "@/app/providers"
import { RootDocument, rootMetadata } from "@/app/root-document"
import { InternalHeader } from "@/features/skiftlista/components/InternalHeader"
import {
  activateRequestLocale,
  getLocaleStaticParams,
  resolvePageLocale,
} from "@/lib/app-locale"
import { skiftlistaDemo } from "@/lib/skiftlista-demo"

export const generateMetadata = rootMetadata

export function generateStaticParams() {
  return getLocaleStaticParams()
}

/**
 * Leaders' pages, which belong to Kvarteret Personal rather than the public
 * site: Personal's top bar instead of the site's navbar and footer, so moving
 * between Personal and the shift list feels like one place.
 */
export default async function InternalLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const locale = await resolvePageLocale(params)
  activateRequestLocale(locale)
  const messages = await getMessages()

  return (
    <RootDocument lang={locale}>
      <NextIntlClientProvider messages={messages}>
        <Providers>
          <div className="flex min-h-screen flex-col bg-card">
            {skiftlistaDemo() && (
              // As on Personal's pages in the demo.
              <div className="border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900">
                Demo, falske data. Ingen ekte personer.
              </div>
            )}
            <InternalHeader />
            <main className="mx-auto flex w-full max-w-screen-2xl flex-1 flex-col px-4 py-6 lg:px-8 lg:py-8">
              {children}
            </main>
          </div>
        </Providers>
      </NextIntlClientProvider>
    </RootDocument>
  )
}
