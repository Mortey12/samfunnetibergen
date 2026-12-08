# Skiftlista leader page

`/{nb,en}/skiftlista` is where bar leaders plan who works which shift each week.
It shows a bar's week (shifts, places, who holds them and red and yellow
warnings) beside the pool of volunteers, and lets a leader place, move and
remove people, take suggestions, and publish the week. The page is `noindex`,
is not in the sitemap, and is excluded from PostHog tracking, since it shows
volunteers' names and answers.

Kvarteret Personal owns the data and the rules. The website only shows them and
sends the leader's changes; it stores nothing of its own except a cookie with
the last bar opened (`skiftlista_bar`).

## Access

Personal decides access, as for the statistics page. Its `kvarteret_session`
cookie is shared on `.samfunnetibergen.no`, and the website forwards only that
cookie to Personal's leader routes under `/api/v1/shifts`
(`apps/web/src/features/skiftlista/server/personal.ts`):

- Admin plans every bar; Gruppeadmin plans the groups they manage and the
  groups below them.
- Anyone else sees a notice. Visitors without a session get a button to
  `{PERSONAL_APP_BASE_URL}/login?next=/skiftlista`, and Personal's
  `/skiftlista` sends them back here.

Every change is a server action (`apps/web/src/features/skiftlista/actions/`)
that also sends `X-Skiftlista-Client: samfunnetibergen` and the week version it
read as `If-Match`, so two leaders cannot overwrite each other unknowingly.
Personal answers errors and warnings as codes; the texts live in
`messages/nb.json` and `messages/en.json` under `Skiftlista`.

The board opens on the bar asked for in `?bar=`, else the leader's own bar (one
where they have a verv), else the last bar opened, else the first. `?uke=`
picks the week and `?forslag=1` shows the engine's suggestions on the board.

## Configuration

Website (server-only):

- `PERSONAL_APP_BASE_URL`: defaults to `https://personal.samfunnetibergen.no`.
- `PERSONAL_SESSION_COOKIE_NAME`: defaults to `kvarteret_session`.

Personal:

- `SESSION_COOKIE_DOMAIN=.samfunnetibergen.no` so the session reaches the
  website.
- `WEBSITE_BASE_URL`: defaults to `https://www.samfunnetibergen.no`; Personal's
  `/skiftlista` redirects there.

Deploy Personal first (the stacked Skiftlista PRs in kvarteret-personal); until
the leader routes answer, the page shows "utilgjengelig".

## Trying it locally

Run Personal with its dev seed, which creates the bars, fake volunteers and
weeks (`scripts/dev/bootstrap.py` in kvarteret-personal), then start the website
against it:

    PERSONAL_APP_BASE_URL=http://localhost:8001 npm --workspace @samfunnet/web run dev

Log in on Personal's `/login` with the dev user it prints, and open
`http://localhost:3187/nb/skiftlista`.

## Code

- `apps/web/src/app/[locale]/skiftlista/page.tsx`: the route.
- `apps/web/src/features/skiftlista/domain/`: pure functions (grid, pool
  ranking, the week as an Excel sheet, clock times) with vitest tests.
- `apps/web/src/features/skiftlista/server/`: calls to Personal.
- `apps/web/src/features/skiftlista/actions/`: server actions for changes.
- `apps/web/src/features/skiftlista/components/`: the board, the pool and the
  dialogs.
