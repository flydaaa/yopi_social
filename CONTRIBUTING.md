# contributing to yopi

thanks for helping out with the site. here is how to get running and keep things tidy.

## local dev

```bash
npm install
npm run dev
```

open http://127.0.0.1:5173 in your browser.

to test form submissions without sending anything to discord:

```bash
cp .env.example .env.local
# set VITE_FORMS_ENDPOINT=http://127.0.0.1:8787
npm run forms:relay   # terminal 1
npm run dev           # terminal 2 (restart after editing .env.local)
```

`.env.local` is ignored by git.

## editing content

day-to-day content (minecraft info, giveaways, events, links, rules, faq, team) lives in `src/config/siteConfig.ts`. empty arrays are fine and render clean empty states.

## style & design tokens

- keep ui copy **lowercase** to match the rest of the site.
- use the css custom properties defined in `src/index.css` instead of hard-coded colors.
- check both **light** and **dark** themes (`data-theme="light"` / `data-theme="dark"`) for visual parity and readable contrast.

## adding a new page

every route is a real static html entry so link previews and direct loads return 200 with accurate metadata. when adding a page:

1. add the route (`path`, `label`, `title`, `description`) to `SITE_ROUTES` in `src/config/routes.ts`.
2. add the section to `SECTIONS` in `src/App.tsx`.
3. add its entry file to `build.rollupOptions.input` in `vite.config.ts`.
4. create `<route>/index.html` with its matching title, description, canonical url, and full og/twitter meta tags (copy from `index.html`).
5. add `<loc>https://yopi.social/<route>/</loc>` to `public/sitemap.xml`.
6. run `npm run check:routes` to confirm everything matches.

## checks before opening a pr

run the same checks ci runs:

```bash
npm run typecheck
npm run typecheck:worker
npm run check:routes
npm run lint
npm run test:run
npm run build
```

if you touch `forms-worker/`:

```bash
npm --prefix forms-worker run typecheck
npm --prefix forms-worker run test:run
```

## commit & payload notes

- keep **formatting-only changes** in their own commit so diffs stay easy to review.
- changes to `CustomBotPayload` (in `src/forms/`) must be coordinated with the external forms worker before deploying, since it validates that exact request shape.
