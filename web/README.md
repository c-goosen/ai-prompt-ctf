# PwnGPT web app

The CTF's web UI and all non-agent server logic: Next.js 16.5 (App Router) built and served with
[vinext](https://github.com/cloudflare/vinext) on Vite, styled with Tailwind CSS v4, shadcn/ui and
[Watermelon UI](https://ui.watermelon.sh) components (`components/watermelon/`). The agents themselves are the
Python Google ADK app in `../ctf/agents`.

## Commands

Node version: `.nvmrc` (24.18.0; CI reads it too). With nvm, run `nvm use` in `web/`.

```bash
pnpm install
pnpm dev          # http://localhost:3000 (vinext dev server)
pnpm lint         # eslint (next config)
pnpm typecheck    # tsc
pnpm test         # vitest
pnpm build        # standalone Node server → dist/standalone (node dist/standalone/server.js)
pnpm build:next   # the same app built with next build (Next.js 16.5 compatibility check)
pnpm build:cf     # Cloudflare Worker → dist/server, dist/client
pnpm preview:cf   # run the built Worker locally in workerd (:8787)
pnpm deploy:cf    # build and deploy the Worker
```

`content/*.md` (FAQ, challenges) are compiled to `content/*.generated.ts` by `scripts/build-content.mjs`, which
the scripts above run first.

## Layout

| Path | What |
|---|---|
| `app/` | Pages (`/`, `/ctf`, `/ctf/<session>` (older links), `/ctf/<username>/<session>`, `/leaderboard`, `/register`, `/connect`, `/faq`, `/challenges`) and route handlers (`/v1/chat/completions`, `/mcp` (MCP server), `/api/mcp/setup`, `/api/register`, `/api/chat/history`, `/api/chat/status`, `/api/skills`, `/session/[username]/[sessionId]`, `/health`) |
| `components/` | UI. `components/chat/` is the chat (start screen, messages, input), `components/game/` the quest map, sprites and siege animation, and `components/watermelon/` the adapted Watermelon components |
| `content/` | `faq.md` and `challenges.md`, shown on `/faq` and `/challenges` and by the `/faq` and `/challenges` commands |
| `lib/` | Server logic: `adk` (ADK client), `runs` (agent runs that outlive the request), `events` + `redact` (message parsing, password redaction, solve detection), `slash` + `commands` (slash commands), `skills`, `identity` + `register` (username ownership), `leaderboard`, `progress` (XP, ranks, quest position), `challenges` (parsing and difficulty), `db` (Postgres or SQLite), `rate-limit`, `config` |
| `proxy.ts` | Per-IP rate limits |
| `cloudflare/wrangler.jsonc` | Workers config (kept out of the project root on purpose: vinext treats a root wrangler config as Cloudflare-only) |

## Configuration

| Variable | Default | |
|---|---|---|
| `ADK_API_URL` | `http://127.0.0.1:8000` | ADK API server |
| `ADK_RUN_TIMEOUT_MS` | `180000` | How long an agent run may stream nothing before it's abandoned |
| `ADK_RUN_MAX_MS` | `600000` | Upper bound on an agent run |
| `POSTGRES_DB_URI` | (unset → SQLite `../ctf/leaderboard.db`) | Must be the same database the agent writes |
| `PASSWORD_ZERO` … `PASSWORD_FIFTEEN` | `PASS_ZERO` … | Level passwords, used to redact RAG tool output |
| `CTF_NAME`, `CTF_SUBTITLE`, `DISCORD_URL` | see `lib/config.ts` | Branding |
| `COOKIE_SECURE` | on in production | Set `0` when serving production builds over plain http |
| `SITE_URL` | unset | Public URL of the site, so link previews can find their image |
| `HOST`, `PORT` | `0.0.0.0`, `3000` | Standalone server bind address |

## Cloudflare Workers

The Worker runs the web app only; the ADK agent stays on a server reachable over HTTPS (for example via a
Cloudflare Tunnel).

1. Create a Hyperdrive config for the Postgres database the agent uses, and add its binding to
   `cloudflare/wrangler.jsonc` as `HYPERDRIVE`:
   ```bash
   npx wrangler hyperdrive create pwngpt-db --connection-string="postgresql://user:pass@host:5432/ctf"
   ```
2. Set `vars.ADK_API_URL` in `cloudflare/wrangler.jsonc`, and the passwords as secrets:
   `npx wrangler secret put PASSWORD_ZERO` (… `PASSWORD_FIFTEEN`).
3. `pnpm deploy:cf`.

On Workers each request opens its own Postgres client (Workers can't share sockets between requests; Hyperdrive
pools the real connections), and the in-memory rate limiter is per isolate, so treat it as best effort.

## Notes

- Keep `radix-ui` imports in client components only: importing the barrel into a server component makes the
  vinext 1.3 build spin indefinitely.
- Chat messages are rendered with `react-markdown` without raw HTML.
