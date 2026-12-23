# yopi

the website for the **yopi** discord server: minecraft, giveaways, events, nun (custom discord status), letters to santa, mod applications, ban appeals, rules and team.

react 18 + typescript + vite 6 + react-router. no database. a small cloudflare worker serves the live discord data.
one endless scroll, ten sections, one config file, deployed to github pages at **https://yopi.social**.

## run it locally

```bash
npm install
npm run dev
```

open http://127.0.0.1:5173

## build

```bash
npm run build     # tsc + vite build -> dist/
npm run preview   # serve the built files
```

## the pages

| url | what it shows |
|---|---|
| `/` | hero, mascot, and the three shortcut cards |
| `/minecraft/` | ip, version, how to join, gallery, mc rules |
| `/giveaways/` | active giveaways and past winners |
| `/events/` | events, filters, local times |
| `/nun/` | nun — build your own custom discord status (community project) |
| `/santa/` | letters to santa (limited time) |
| `/apply/` | mod application |
| `/appeals/` | ban appeal |
| `/rules/` | chat, voicechat and faq |
| `/team/` | staff cards |

every url is a real html file (`minecraft/index.html`, `apply/index.html`, ...) listed in `vite.config.ts`, so each one answers 200 with its own title and link preview. unknown urls get `public/404.html`.

each url starts at its own section: `/` opens at home, `/nun/` opens at nun, `/santa/` opens at letters to santa, `/apply/` opens at the mod application, `/appeals/` opens at the ban appeal, and the ten sections stay on the page as one scroll. so no two addresses serve the same first screen, the wheel goes up and down from every section, and scrolling by hand updates the address to the section you are looking at. the menu and the edge arrows move you to another page.

when you add a page: add it to `SITE_ROUTES` in `src/config/routes.ts` (path, label, title, description), add its section to `SECTIONS` in `src/App.tsx`, add the folder with an `index.html`, and add it to the `input` list in `vite.config.ts`.

## where the content lives

**everything you edit day to day is in `src/config/siteConfig.ts`.** no component changes needed.

| section | what it controls |
|---|---|
| `server` | name, invite link, tagline, mascot image, hero animation (`heroImage`), promo images (`promoImages`), hero pills |
| `minecraft` | server name, status, version, java + bedrock address, how-to-join steps, features, gallery, rules |
| `giveaways` / `pastWinners` | giveaway cards with countdowns, past winner list |
| `events` | event cards, category filters, timezone display |
| `communityHighlights` / `memberPerks` / `galleryItems` | the community section (hidden while all three are empty) |
| `webhooks` | form payload settings; the default endpoint is `FORMS_ENDPOINT` in `src/forms/endpoint.ts` |
| `santa` | when letters to santa close (`closesAt`) |
| `nun` | links for the nun promo: app (`url`), status page, how it works, faq, report |
| `rules` / `rulesFooter` | server rules, grouped, with punishment pills |
| `faq` | faq accordion (hidden while empty) |
| `staffTeam` | team cards, avatars in `public/team/` |

empty arrays are fine. the page shows a tidy empty state instead of a broken grid.

### nun

`/nun/` promotes [nun](https://nun.nl0.net/), a free custom discord status app made by the people behind the nun bot and the /yopi community. it is a plain promo section: the buttons and links use `siteConfig.nun` (`url`, `statusUrl`, `howUrl`, `faqUrl`, `reportUrl`), and the home page has a banner that opens the section. there is no form or worker endpoint for it.

### minecraft version

mojang numbers releases by year since 2026 (`26.1`, `26.2`, `26.3`, `26.4`), so `26.4` is the current java release (8 dec 2026). it lives in `siteConfig.minecraft.version`, and the join steps repeat it as text.

## the forms

two forms in `src/components/FormsPortal.tsx`: a **mod application** on `/apply/` and a **ban appeal** on `/appeals/`. each page has a small link to the other form.

both validate in the browser, build a payload, and post json to `siteConfig.webhooks` (the default endpoint is `FORMS_ENDPOINT` in `src/forms/endpoint.ts`, overridable with `VITE_FORMS_ENDPOINT`):

- `format: 'custom-bot'` posts `{ type, submittedAt, server, applicant, answers }`
- `format: 'discord-webhook'` posts a discord embed instead

the live endpoint is a cloudflare worker. it wants a real discord user id in `applicant.discordUserId`. when the visitor enters a username, the form first asks the `yopi` worker (`GET /resolve?username=...`) for the matching id and sends that id to the forms worker. a username works for members of the yopi discord server (and banned users when the bot can read the ban list); if it cannot be matched, the form asks for the numeric id instead. the forms worker's cors header only lists `https://yopi.social`, so other origins may not be able to read the reply.

mod application answers also go through `src/forms/profanity.ts` before sending. it matches whole words only, folds common leet spellings, and stops the send with **this cannot contain swears.** on the field.

to test locally, point the forms at your own endpoint:

```bash
cp .env.example .env.local
# edit VITE_FORMS_ENDPOINT=https://your-test-worker.workers.dev
```

`.env.local` is ignored by git. if the url is empty the form runs in preview mode and shows copyable json, which is enough for layout work.

### test the forms locally (they really send)

the repo has a tiny relay that accepts the post and prints it. nothing reaches discord.

```bash
npm run forms:relay   # terminal 1 — listens on http://127.0.0.1:8787
```

```bash
# .env.local
VITE_FORMS_ENDPOINT=http://127.0.0.1:8787
```

```bash
npm run dev           # terminal 2 — restart it after editing .env.local
```

submit the form in the page and the json shows up in terminal 1.

### letters to santa

`/santa/` is a limited-time form for christmas. the visitor gives their discord username or id and a wish. the page closes itself after `santa.closesAt` in `src/config/siteConfig.ts` (11:59 pm est on december 25) and shows a closed note. update that date and `SANTA_CLOSES_AT` in `worker/wrangler.toml` to reopen it next year.

the page posts `{ "handle": "...", "wish": "..." }` to `POST https://yopi.yopisocial.workers.dev/santa` on the `yopi` worker. the worker looks up the username or member id in the yopi server (the sender must be a member) and sends the wish to discord with the `yopi-mc` bot:

- if `SANTA_CHANNEL_ID` is set in `worker/wrangler.toml`, it posts to that channel (the bot needs view channel and send messages there).
- otherwise it dms the user ids in `SANTA_RECIPIENT_IDS`, or the server owner when that list is empty.

wishes are capped at 500 characters. each discord user can send one letter every 30 seconds, and each ip address one every 10 seconds. the worker answers `400 invalid_username | invalid_wish`, `403 forbidden_origin`, `404 not_found | not_found_id`, `410 santa_closed`, `429 too_many_letters`, `502 delivery_failed`, or `503 lookup_unavailable | santa_unavailable`.

## live discord data

the home page shows a live online / total member count, and the team cards read names, usernames and avatars from discord.

both come from the `yopi` cloudflare worker in `worker/`:

- `GET https://yopi.yopisocial.workers.dev/live` returns `{ online, total, offline, team, ... }`.
- `GET https://yopi.yopisocial.workers.dev/resolve?username=<handle>` returns `{ ok: true, id, username }` for an exact server username. otherwise it answers `400 invalid_username`, `404 not_found`, or `503 lookup_unavailable`.
- `POST https://yopi.yopisocial.workers.dev/santa` takes `{ handle, wish }` and sends a letters-to-santa embed to discord. see "letters to santa" above.
- the count tries the bot count first, then falls back to the public invite `discord.gg/yopi`.
- team profiles and username lookups need the bot token as the worker secret `DISCORD_BOT_TOKEN`:

  ```bash
  npx wrangler secret put DISCORD_BOT_TOKEN --config worker/wrangler.toml
  ```

- deploy worker changes with:

  ```bash
  npx wrangler deploy --config worker/wrangler.toml
  ```

the site polls every 30 seconds. if the worker is down, it keeps the last count and falls back to `siteConfig.staffTeam` for the team. the team filter is `TEAM_HANDLES` (or `TEAM_USER_IDS` / `TEAM_ROLE_IDS`) in `worker/wrangler.toml`.

`/resolve` searches the guild's members with the bot token, so the bot must be in the yopi server. banned applicants are matched from the guild ban list when the bot can read bans. a discord user who is not in the server cannot be matched by username and must use their numeric id.

## deploy

the live site is published from the `gh-pages` branch. github pages is configured for branch deployment from `gh-pages` (root).

```bash
npm run deploy:pages
```

this builds `dist/` and pushes it to `gh-pages`; github pages rebuilds `yopi.social`.

`public/CNAME` ships `yopi.social` inside the build, so the custom domain stays. do not add a second CNAME at the root of `main`; pages only uses the one in the published build.

also in `public/`: `robots.txt`, `sitemap.xml`, and `404.html` (github pages serves it for unknown paths).

## structure

```
worker/                       cloudflare worker for live discord data
src/
  App.tsx                     page order
  config/siteConfig.ts        all content
  forms/                      types, validation, payload builders
  hooks/                      useTheme, useCountdown
  utils/                      clipboard, status pill
  components/
    minecraft/artwork.tsx     feature icons + gallery svg art
    *.tsx                     one file per page section
  styles/                     portal.css, community.css, forms.css, santa.css, nun.css
```

## known issues

- **no license yet.** add one before the repo gets wider use.
- **no linter, formatter or tests yet.** when you want them:

  ```bash
  npm i -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks prettier
  npm i -D vitest jsdom @testing-library/react
  ```

  run a formatter once, in its own commit, so the diff stays reviewable.
