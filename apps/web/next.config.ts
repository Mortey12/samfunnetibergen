import { networkInterfaces } from "node:os"
import { resolve } from "node:path"
import { withPostHogConfig } from "@posthog/nextjs-config"
import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

import { DEMO_PERSONAL_PATHS, skiftlistaDemo } from "./src/lib/skiftlista-demo"
import { legacyStudioRedirects } from "./src/lib/studio-url"

const withNextIntl = createNextIntlPlugin()

function localNetworkOrigins(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter(iface => iface && iface.family === "IPv4" && !iface.internal)
    .map(iface => iface!.address)
}

const nextConfig: NextConfig = {
  allowedDevOrigins: localNetworkOrigins(),
  // Tag assets and server actions with the Vercel deployment id so an open tab
  // keeps talking to the build it loaded. Without this, a tab that loaded an
  // older build posts a server action id the current deployment no longer has,
  // which breaks in-flight form submissions after a deploy.
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID,
  images: {
    // Next's defaults plus 1440: without it a card filling ~700px on a 2x
    // screen jumps from 1200 to 1920 and downloads twice the bytes.
    deviceSizes: [640, 750, 828, 1080, 1200, 1440, 1920, 2048, 3840],
    remotePatterns: [
      { protocol: "https", hostname: "cdn.sanity.io" },
      { protocol: "https", hostname: "cdn.prod.website-files.com" },
      { protocol: "https", hostname: "cms.kvarteret.no" },
      { protocol: "https", hostname: "personal.samfunnetibergen.no" },
      // Keep stored legacy image URLs working during the domain transition.
      { protocol: "https", hostname: "personal.kvarteret.no" },
      {
        protocol: "https",
        hostname: "personaldatabasen.blob.core.windows.net",
      },
    ],
  },
  transpilePackages: [
    "@samfunnet/content-domain",
    "@samfunnet/party",
    "sanity",
    "next-sanity",
    "@sanity/vision",
    "@sanity/ui",
    "@sanity/icons",
  ],
  turbopack: {
    // The workspace package and temporary Studio adapter resolve source from
    // the repository root, one level above this Next app.
    root: resolve(process.cwd(), "../.."),
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  async redirects() {
    return [
      ...legacyStudioRedirects,
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "(?:www\\.)?blifrivillig\\.no",
          },
        ],
        destination: "https://www.samfunnetibergen.no/nb/grupper",
        permanent: false,
      },
      {
        source: "/program",
        destination: "/nb/arrangementer",
        permanent: true,
      },
      {
        source: "/program/:event",
        destination: "/nb/arrangementer/:event",
        permanent: true,
      },
      {
        source: "/komiteer",
        destination: "/nb/grupper",
        permanent: true,
      },
      {
        source: "/komiteer/:group",
        destination: "/nb/grupper/:group",
        permanent: true,
      },
      {
        source: "/bli-aktiv",
        destination: "/nb/grupper",
        permanent: false,
      },
      {
        source: "/kontakt-oss",
        destination: "/nb/kontakt",
        permanent: true,
      },
      {
        source: "/:locale/tilgjengelighet",
        destination: "/:locale/nyttig",
        permanent: true,
      },
    ]
  },
  async rewrites() {
    // Hosted Skiftlista demo only: Personal's admin pages and login under this site's address.
    // Before the site's own pages, so "/" is Personal's Oversikt.
    const personal = (process.env.PERSONAL_APP_BASE_URL ?? "").replace(
      /\/+$/,
      "",
    )
    const demo =
      skiftlistaDemo() && personal
        ? DEMO_PERSONAL_PATHS.map(source => ({
            source,
            destination: `${personal}${source}`,
          }))
        : []
    return {
      beforeFiles: demo,
      afterFiles: [
        {
          source: "/ingest/static/:path*",
          destination: "https://eu-assets.i.posthog.com/static/:path*",
        },
        {
          source: "/ingest/array/:path*",
          destination: "https://eu-assets.i.posthog.com/array/:path*",
        },
        {
          source: "/ingest/:path*",
          destination: "https://eu.i.posthog.com/:path*",
        },
      ],
    }
  },
  skipTrailingSlashRedirect: true,
}

const config = withNextIntl(nextConfig)

// PostHog source-map upload only runs when its personal API key is present.
// Since sourcemaps default to enabled, the plugin throws in environments
// without that key (e.g. Vercel), which breaks the build. Fall back to the
// plain config there. The project id and host are public defaults.
const posthogApiKey = process.env.POSTHOG_CLI_API_KEY
const posthogProjectId = process.env.POSTHOG_CLI_PROJECT_ID || "202551"

export default posthogApiKey
  ? withPostHogConfig(config, {
      personalApiKey: posthogApiKey,
      projectId: posthogProjectId,
      host: process.env.POSTHOG_CLI_HOST || "https://eu.i.posthog.com",
      sourcemaps: {
        releaseName: "samfunnetibergen",
        releaseVersion: process.env.POSTHOG_RELEASE_VERSION,
        build: process.env.POSTHOG_RELEASE_BUILD,
      },
    })
  : config
