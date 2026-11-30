# Production Environment Contract

Source of truth: application references in `app/`, `lib/`, `proxy.ts`, and tests. No `.env.example` exists in this repository.

Statuses in this document describe code requirements, not the current production secret values. The protected `GET /api/dev/github-diagnostics` route reports safe runtime statuses only.

| Variable | Required | Phase / side | Consumers | Classification | Missing or invalid behavior |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Runtime/build, browser and server | `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/admin.ts`, `proxy.ts` | Required public | Browser, auth, proxy, and server database clients cannot connect |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Runtime/build, browser and server | Same Supabase client modules and `proxy.ts` | Required public | Browser/authenticated client cannot initialize |
| `NEXT_PUBLIC_APP_URL` | Recommended | Runtime/build, browser and server | `lib/url/origin.ts` | Public deployment URL | Used for OAuth redirects; falls back to the request origin and `https://surface.benzoicai.com` in production |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes for webhook, worker, persistence, and diagnostics | Runtime, server only | `lib/supabase/server.ts`, admin persistence paths | Required server secret | Trusted writes and worker operations fail |
| `SUPABASE_SECRET_KEY` | No, legacy fallback | Runtime, server only | `lib/supabase/server.ts` | Legacy/optional server secret | Used only when the service-role key is absent; should not be the production primary |
| `GITHUB_APP_NAME` | Yes | Runtime, server only | `app/api/github/install/route.ts` | Required server identifier | Install endpoint returns 503 when configured name and authenticated app-name lookup are unavailable; no guessed GitHub slug is used |
| `GITHUB_APP_ID` | Yes | Runtime, server only | `app/api/github/setup/route.ts`, `lib/github/installations.ts` | Required server identifier | App JWT cannot be created |
| `GITHUB_APP_PRIVATE_KEY` | Yes | Runtime, server only | App JWT signing in setup and installation helpers | Required server secret | App authentication fails; PEM structure is validated by diagnostics |
| `GITHUB_WEBHOOK_SECRET` | Yes | Runtime, server only | `app/api/github/webhook/route.ts` | Required server secret | Webhooks are rejected or route reports not configured |
| `ANALYSIS_WORKER_SECRET` | Yes unless `CRON_SECRET` is used | Runtime, server only | `app/api/dev/analysis-worker/route.ts` | Required server secret | Worker rejects invocations |
| `CRON_SECRET` | Optional fallback | Runtime, server only | Worker route | Optional server secret | Worker can use it only when `ANALYSIS_WORKER_SECRET` is absent |
| `GEMINI_API_KEY` | Optional | Runtime, server only | `lib/analysis/providers/gemini.ts` | Optional provider secret | Deterministic analysis remains available through the fallback provider |
| `GEMINI_MODEL` | No | Runtime, server only | Gemini provider | Optional provider setting | Defaults to the provider's configured model |
| `STRIPE_SECRET_KEY` | Required for billing operations | Runtime, server only | `lib/billing/stripe.ts` | Feature-required server secret | Checkout, portal, and billing operations fail |
| `STRIPE_WEBHOOK_SECRET` | Required for Stripe webhook handling | Runtime, server only | `lib/billing/stripe.ts` | Feature-required server secret | Stripe webhook signatures cannot be verified |
| `STRIPE_PRO_MONTHLY_PRICE_ID` | Required when that checkout path is used | Runtime, server only | `lib/billing/plans.ts` | Optional until plan is sold | Pro monthly checkout cannot resolve a price |
| `STRIPE_PRO_YEARLY_PRICE_ID` | Required when that checkout path is used | Runtime, server only | `lib/billing/plans.ts` | Optional until plan is sold | Pro yearly checkout cannot resolve a price |
| `STRIPE_TEAMS_MONTHLY_PRICE_ID` | Required when that checkout path is used | Runtime, server only | `lib/billing/plans.ts` | Optional until plan is sold | Teams monthly checkout cannot resolve a price |
| `STRIPE_TEAMS_YEARLY_PRICE_ID` | Required when that checkout path is used | Runtime, server only | `lib/billing/plans.ts` | Optional until plan is sold | Teams yearly checkout cannot resolve a price |
| `ADMIN_USER_IDS` | Optional | Runtime, server only | `app/api/dev/github-diagnostics/route.ts` | Optional production authorization | Diagnostics also allow a Supabase user with `app_metadata.role=admin` |
| `GITHUB_BENCHMARK_TOKEN` | No | Runtime, server/dev benchmark | `lib/github/service.ts`, benchmark tests | Optional development/benchmark | Authenticated or public benchmark modes use their existing paths |
| `NODE_ENV` | Framework-provided | Runtime | Production guards, test JWT fallback, callback logging | Built-in environment | Controls production/test behavior; not an application secret |

## Derived routes and deployment assumptions

- OAuth callback: `/auth/callback`; its origin uses `NEXT_PUBLIC_APP_URL` when configured, then the incoming request, with the production domain as the final fallback. A valid Supabase user session completes sign-in and continues to GitHub App installation; the GitHub provider token is optional because GitHub App installation credentials are the primary repository-access path.
- The `/` route redirects directly to `/login` rather than performing remote Supabase user and profile lookups. The login page restores an existing browser session and then routes signed-in users to `/dashboard`.
- GitHub App setup callback: `/api/github/setup`. Configure the canonical HTTPS URL as the GitHub App's Setup URL and enable redirect on update; updates for an installation already owned by the signed-in Surface user synchronize access, verify and activate selected repositories within plan limits, and return to `/dashboard`. Failed verification or plan-limit conflicts return to repository onboarding; first-time installs continue through repository verification.
- GitHub webhook: `/api/github/webhook`.
- Verified GitHub deliveries are stored with their payload in `github_webhook_deliveries` before `/api/github/webhook` acknowledges them. The `/api/dev/analysis-worker` cron claims delivery rows using a database lease before processing; expired leases are reclaimed, transient failures are retried, and terminal failures retain their payload for replay.
- Worker: `/api/dev/analysis-worker`, authenticated with a bearer token. It processes one webhook delivery and one analysis job per invocation.
- Failed webhook deliveries can be requeued with `POST /api/dev/github-webhook-replay` using the worker bearer token and JSON body `{"deliveryId":"<GitHub delivery ID>"}`. Replayed deliveries are processed by the next worker invocation.
- The repository declares a Vercel cron for the worker in `vercel.json`; that declaration does not prove a Hostinger scheduler exists or supplies the bearer token.
- No Vercel-only environment variable or `VERCEL_*` reference was found in application code.
- The diagnostic route is admin-gated and reports statuses only. It never returns secret values, tokens, private keys, cookies, authorization headers, or webhook signatures.
