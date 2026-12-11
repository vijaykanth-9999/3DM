# 3DM Secret Santa 2026

> Every Character Has a Secret. Every Secret Has a Santa.

Private character-based Christmas game for 3DM Agency. An organizer imports a linked employee/character roster, generates a cryptographically randomized derangement, validates and locks the mapping, and explicitly sends private individual missions. Employees authenticate by email OTP and see only their character and clue. The organizer controls the physical TV reveal.

## Delivery status — read first

> **Live project update (11 December 2026):** The live database has been reconciled and its synthetic SQL integration tests passed. This bundle includes a browser-safe `.env.local` for the existing project. Read [Live setup and verified status](docs/LIVE-SETUP.md) first. **Do not run `supabase db push` or `supabase db reset` against that live project using the standalone baseline migration.** The original delivery status below describes the earlier build; see the live handoff for current evidence and outstanding Auth, Edge, Resend and deployment requirements.

The repository was created from scratch because no selected project repository was mounted in the development environment. It contains the application implementation, SQL migration, Edge Functions, local setup and deployment configuration. It is **not yet verified against a running Supabase project or Resend**. NPM registry DNS was blocked; Docker, the Supabase CLI and Deno were unavailable. The full React 18/Vite install, build and dependency audit could not run. No deployment, real employee data or email send occurred. See `docs/TESTING.md` for measured results, gaps and the go-live gate.

**Live update:** the existing hosted database was reconciled and tested, and both Edge Functions were deployed with sending disabled. See `docs/LIVE-SETUP.md` for current status and account actions. The fresh database instructions below apply only to a disposable project.

The production application contains no fabricated assignments or simulated database/email backend. Browser fixtures live only in `tests/` and the fictional TV rehearsal is a clearly labeled organizer-only feature. The offline React UMD test runtime used for constrained UI checks is not shipped as a production dependency.

## Stack and architecture

- React 18, TypeScript, Vite; responsive custom CSS, SVG and CSS motion. Custom CSS/icon glyphs replace Tailwind, Lucide and Framer Motion because dependencies could not be fetched in the development environment. No external fonts or artwork needed. The 3DM wordmark is typographic, not an official logo asset.
- Supabase Auth, PostgreSQL and server-side SQL RPCs. All application tables have RLS enabled with no direct browser role grants. Admin RPCs verify the authenticated organizer; employee RPC projects only the caller's safe data.
- Edge Function `organizer` validates upload files with ExcelJS and csv-parse, provisions Auth accounts without sending invitations, generates Excel exports, builds private mission emails and calls Resend. Edge Function `resend-webhook` verifies signed events and reconciles delivery status.
- Netlify static hosting; no service-role or Resend secrets in the frontend. Session tokens are stored in sessionStorage (or memory if unavailable); assignment data is held only in memory, not browser storage. Admin exports remain confidential files.

```
React frontend -> Supabase Auth / restricted SQL RPCs
                -> organizer Edge Function -> Resend API
Resend signed webhook -> resend-webhook Edge Function -> service-only RPC
PostgreSQL -> participants, characters, assignments, gifts, email logs, audit
```

## 1. Run locally (recommended: disposable Supabase stack)

Prerequisites: Node.js 20 or 22, npm, Docker running, Supabase CLI, and a network connection for dependencies and container images. Use a dedicated local/test project; do not point the tests at the employee production database. From this folder:

```sh
npm install
npm test
npm run build
supabase start
supabase status
```

The CLI starts a local stack and applies migrations; on a **disposable local database only**, `supabase db reset` reapplies the migration. Never reset a populated or remote production database. In `supabase status`, copy the API URL and public anon/publishable key. Copy `.env.example` to `.env.local` and set the two values:

```dotenv
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<local public key>
```

Copy `supabase/.env.example` to `supabase/.env.local`. Leave `ENABLE_TEST_EMAILS` and `ENABLE_LIVE_EMAILS` false. For local authentication, Supabase uses its captured-mail inbox (Mailpit/Inbucket depending on CLI version); use the Mailpit URL printed by `supabase status`. Run the Edge Functions and frontend in separate terminals:

```sh
supabase functions serve --env-file supabase/.env.local
npm run dev
```

Open **http://127.0.0.1:5173**. Use `APP_ORIGINS=http://127.0.0.1:5173,http://localhost:5173` in the Edge secrets if opening the 127.0.0.1 URL (both origins are distinct). The local site is safe without Resend configuration: no real mission emails are possible while both send gates are false. Auth OTP emails should be captured by the local inbox, not delivered to external addresses.

### Create the separate organizer

1. Open the local Supabase Studio URL shown by `supabase status` (or the hosted project Dashboard for the authorized project).
2. Authentication -> Users -> Add user. Create a strong password and auto-confirm the organizer's email. Do not send an invitation. Keep the password out of source control.
3. In SQL Editor, run `scripts/bootstrap-admin.sql` after replacing the two placeholders with the organizer's confirmed email and name. This adds the organizer profile. Do not include this organizer in the spreadsheet.
4. Open Organizer access and sign in using that email/password. No default organizer or employee credentials exist.

### Test workflow

- Use `tests/fixtures/dummy-participants.xlsx` or `.csv`, which contain five fictional employees with `.invalid` emails. Use a disposable local stack only.
- In Participants, upload, review row-level validation, edit errors, and import. Download either blank template from the UI. Provision portal accounts in batches (no email sent by provisioning).
- Generate assignments; inspect full mapping and validation; type `LOCK` only when ready. The employee portal receives no assignment before lock.
- In employee login, use a dummy email and read the OTP in the local capture inbox. Never use actual employee addresses in initial tests.
- Track physical gifts; rehearse in TV studio with fictional demo records. Use the real mode only on the organizer device at the offline event.
- For a new event, explicitly reset assignments (historical emails cannot be recalled), clear the roster, configure new event dates, and import the new file. Do not reuse old exported mappings. Review stale Auth users and revoke/remove them in Supabase Auth where appropriate. The single-event database does not preserve a complete previous-event assignment archive; export it privately before reset if policy permits.

## 2. Hosted Supabase configuration (do not run until authorized)

Create a **dedicated** Supabase project. Set the correct Site URL and redirect allow-list, disable public signup and unused providers, require confirmed email, and configure Auth's **Magic Link / OTP** email template with the provided `supabase/templates/otp.html` (includes `{{ .Token }}`). OTP login supports 6–8 digits. For real employee OTP delivery configure verified custom SMTP (Resend SMTP can be used; do not enable production auth email until approval). Set Auth limits and expiry appropriate to the event. Use Supabase's normal Auth rate limits and CAPTCHA or additional Auth protections as required. See official Supabase docs for passwordless auth and email templates.

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase secrets set --env-file supabase/.env.local
supabase functions deploy organizer
supabase functions deploy resend-webhook
```

Review the migration before pushing. `organizer` uses gateway JWT validation plus explicit Auth verification and organizer RPC authorization. The external webhook must have `verify_jwt=false` because it authenticates with its provider signature, not a user JWT. For hosted use, set `.env.local` frontend URL/key to the hosted project. Supabase injects legacy `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` for Edge Functions; make sure those variables are available for this implementation. Only public URL and public key belong in the web build. Service keys are server-only and must never appear in the browser or Git. The browser CSP permits `https://*.supabase.co`; customize the connect-src for a verified custom Supabase domain if using one.

## 3. Resend configuration and approval gate

- Verify a 3DM-controlled sending domain in Resend with the required DNS records (SPF/DKIM, and appropriate DMARC policy). Obtain a restricted API key and approved sender address/display name. Configure `RESEND_API_KEY` and `RESEND_FROM` as Edge secrets. Event email sender may be blank to use the secret, or exactly match `RESEND_FROM`.
- Configure a Resend webhook at `https://YOUR_PROJECT_REF.supabase.co/functions/v1/resend-webhook` for supported sent, delivered, delivery_delayed, bounced, complained, suppressed and failed events where available. Copy the signing secret to `RESEND_WEBHOOK_SECRET`. Requests are checked against raw body HMAC, timestamp, and event ID. Delivery status is never inferred from send acceptance. Test signed events on a disposable environment.
- `APP_ORIGINS` must list the exact local and authorized Netlify origins (comma-separated, no trailing slash).
- `ENABLE_TEST_EMAILS=false` and `ENABLE_LIVE_EMAILS=false` are the default and must remain so until you approve each phase. After explicit approval, enable organizer-only test sends and verify provider results. Only enable employee sends after successful integration/security tests and explicit organizer approval.
- Even with sends enabled, organizer must type `SEND TEST` or `SEND` to send. A test is addressed only to the authenticated organizer and is labeled as a test. Test does not alter participant email status. Send eligible processes one recipient at a time, with pacing; it is not a background queue. Keep the tab open, refresh statuses after interrupted batches, and use retries only for confirmed failures.
- Email claim uses a database lock and provider idempotency key. Ambiguous outcomes are blocked from automatic retries; consult Resend, then use the reconcile form. Stale sending claims can be reconciled after 10 minutes. Do not mark failed unless you have verified non-acceptance. Delivery webhooks can arrive out of order and before send response; inbox events are deduplicated and reconciled by provider ID. A failure is not proof of no send if the network outcome is unknown. Review provider logs after crashes.

## 4. Netlify deployment (after approval)

1. Push reviewed source to a private Git repository, excluding `.env*`, `.offline`, test screenshots with any private data, and dependencies. After `npm install` succeeds, commit the generated `package-lock.json`; run `npm audit` and review dependency updates before production.
2. Add a new Netlify site from that private repo. Build command `npm run build`; publish `dist` (provided `netlify.toml` sets both, plus CSP and security headers). Add only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to Netlify build environment. Do not add service-role/Resend secrets.
3. Configure the final HTTPS site as an allowed `APP_ORIGINS` and in Supabase Auth Site URL/redirect settings. Verify frontend, function and Auth integration in staging, with test roster only. Test security with both employee and organizer JWTs. Do not enable live mission email until approval.
4. Run go-live checklist in `docs/TESTING.md`, then import the actual approved roster, provision accounts, generate/validate/lock, preview messages, send after approval and monitor webhook delivery.

## Organizer workflow / security decisions

- Limits: 250 participants, first sheet only, XLSX or UTF-8 CSV <=2 MB, max 40 columns; formulas rejected. Validation requires nonempty names/clues, valid email formats, unique normalized email and case-insensitive character name. The database independently enforces constraints and organizer exclusion. No self-assignment, no repeated characters or givers; 128 bounded CSPRNG shuffle attempts. Every edit invalidates an unlocked draft.
- Data model keeps character ownership separate from gift giver. Locked assignment reset is explicit and audited. Direct RLS table access is denied to both roles, even if a participant manipulates URLs or client state. The employee safe response includes own name, character, clue and safe event settings only. An organizer can see/export all assignments and run TV mode; treat their device and session as highly privileged. Never distribute the admin export. Clues intentionally contain hints, so organizer must review for accidental names or identifying private information. No individual online identity reveal route exists. The TV mode uses the admin's authenticated data and should be shown on the physical event screen; it is not a publicly accessible or disconnected-first presentation service.
- Default event date is Dec 24, 2026, 18:00 IST (time was not specified in the brief; verify/change it). Gift deadline is Dec 23, 2026, Asia/Kolkata. Budget amount was unspecified; default is 'Within the agreed budget.' Settings are editable before locking to maintain consistency with released missions. Auth accounts use email OTP for employees, password for organizer; HR tracking is part of the authorized organizer workspace, not a separate least-privileged HR role.
- The explicit live-send gates do not replace normal Auth, access controls or organization approval. Enable only after production verification. No credentials are included.

## Key files

| File | Purpose |
| --- | --- |
| `src/main.tsx` | Landing, logins, organizer workspace, employee portal, presentation |
| `src/api.ts` | Auth sessions, Supabase REST/RPC/Edge client, safe CSV export |
| `src/style.css` | Responsive cinematic UI and print layout |
| `supabase/migrations/202612110001_initial.sql` | PostgreSQL schema, constraints, RLS, randomizer, RPCs, audit |
| `supabase/functions/organizer/index.ts` | Authenticated spreadsheet, provision, Excel, mail actions |
| `supabase/functions/resend-webhook/index.ts` | Signed provider delivery event intake |
| `supabase/functions/_shared/core.mjs` | Validation, privacy-safe email, response and signature helpers |
| `scripts/bootstrap-admin.sql` | Organizer creation after Auth account setup |
| `.env.example`, `supabase/.env.example` | Public and server-only settings |
| `tests/core.test.mjs`, `tests/database.sql`, `tests/browser_ui.py` | Local unit, transactional SQL and isolated browser tests |
| `docs/TESTING.md` | Evidence, unverified integrations and release gate |

Official reference pages for configuration: Supabase passwordless email sign-in, Auth email templates, Edge Function authorization headers and secrets; Resend idempotency keys and webhook documentation. Current documentation should be checked during hosted setup.

## Render hosting update

The private GitHub repository is the versioned deployment source. See `docs/RENDER.md`. No database recreation or email sending occurs during deployment. Organizer profile is configured. The original Windows project remains unchanged.
