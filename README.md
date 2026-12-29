# Personal Website

A Next.js personal website cloned from the Base starter, with external service
integrations removed.

## Getting Started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment

No environment variables are required for the default site. See `.env.example`
for the optional PostHog token.

## Deploying

The site builds to static files in `out/`, served by a Cloudflare Worker called
`personal-website` (see `wrangler.jsonc`). Pushing to `main` deploys it.

- Redirects are in `public/_redirects`.
- `worker/index.ts` proxies `/ingest/*` to PostHog.
- `pnpm preview` builds the site and runs it as Cloudflare does.
