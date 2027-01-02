# yopi-forms

Standalone Cloudflare Worker for votable Discord moderator applications and ban appeals.

## Endpoints

- `GET /health` — Health check (`{ ok: true }`)
- `POST /` and `POST /submit` — Accept an application/appeal submission, post an embed with staff voting & decision buttons to Discord, persist to `APPLICATIONS_KV`, and return a high-entropy `trackingCode`.
- `GET /status?code=<trackingCode>` — Return strictly sanitized public status (`type`, `status`, `submittedAt`, `updatedAt`, `publicNote`, and `inviteUrl` only for accepted ban appeals).
- `POST /interactions` — Discord Interactions endpoint (verified via native Web Crypto `Ed25519`) handling `PING`, staff voting buttons, Accept/Reject decision modals, and async post-decision DM / optional auto-unban / message refresh via `ctx.waitUntil(...)`.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create the KV namespace:

   ```bash
   npx wrangler kv namespace create APPLICATIONS_KV
   ```

3. Update `wrangler.jsonc`:
   - Replace `REPLACE_WITH_KV_NAMESPACE_ID` with the ID returned above.
   - Set `MOD_CHANNEL_ID`, `APPEALS_CHANNEL_ID`, and/or fallback `FORMS_CHANNEL_ID`.
   - Optionally set comma-separated `VOTER_ROLE_IDS` and `DECIDER_ROLE_IDS`.
   - Set `AUTO_UNBAN_ON_ACCEPT` to `"true"` if accepted ban appeals should automatically lift guild bans (requires the bot to have `BAN_MEMBERS`).
   - Verify `DISCORD_GUILD_ID`, `ALLOWED_ORIGINS`, `SERVER_INVITE_URL`, and `RECORD_TTL_SECONDS`.

4. Configure secrets (never commit these):

   ```bash
   npx wrangler secret put DISCORD_BOT_TOKEN
   npx wrangler secret put DISCORD_PUBLIC_KEY
   ```

   For local `wrangler dev`, copy `.dev.vars.example` to `.dev.vars` and fill in test values.

5. Sync types, typecheck, and test:

   ```bash
   npm run types
   npm run typecheck
   npm run test:run
   ```

6. Deploy (when ready):

   ```bash
   npx wrangler deploy
   ```

7. In the **Discord Developer Portal** → your application → **General Information**, set **Interactions Endpoint URL** to:

   ```text
   https://<worker>.workers.dev/interactions
   ```
