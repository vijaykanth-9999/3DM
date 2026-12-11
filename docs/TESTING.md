# Testing and release verification

## Results measured on December 11, 2026

| Check | Result | Scope |
|---|---|---|
| Shared JavaScript unit tests | 14/14 passed | Normalization, duplicates, missing clues, organizer exclusion, row/header checks, email privacy and escaping, send response classification, signature verification, date formatting |
| Real dummy XLSX ZIP preflight | Passed | 5-row workbook archive check only; not SheetJS workbook parsing |
| Frontend API TypeScript strict check | Passed | `src/api.ts`, using installed TypeScript 5.8.3 |
| TS/TSX transpilation | Passed | Local frontend and both Edge Function source files; syntax only, not complete React/Deno typechecking |
| Local HTTP serving | HTTP 200 | Index, transpiled app JS, API JS, CSS; temporary server was stopped after checks |
| Browser UI checks | 10/10 reported checks passed | In-memory Chromium with test-only five-employee fixture responses; not a live backend. No page JavaScript errors in successful run. |
| Visual review | Passed on sampled screens | Desktop landing, dashboard, employee portal; responsive landing and employee screenshots. Fixed obscured confidentiality tag, mobile description spacing and TV selection event handling. |
| `npm install` / Vite build / audit | Blocked | npm registry DNS `EAI_AGAIN`; no production lockfile/build output available. |
| PostgreSQL integration and RLS checks | Not run | PostgreSQL server, Supabase CLI, Docker and service credentials unavailable. Runnable disposable SQL suite supplied. |
| Live SheetJS import/export and Edge Functions | Not run | Deno/runtime package resolution unavailable. |
| Real organizer password / employee OTP | Not run | No connected Supabase project. Browser tests only validate UI behavior against fixture responses. |
| Resend live accepted/rejected/delivered events | Not run | No API key, verified sender, webhook secret or authorization; response classifications and signature helpers unit-tested with synthetic inputs. |
| Fullscreen and print | Not run | Managed Chromium policy disallows fullscreen/printing and localhost navigation. Layout and controls tested in an in-memory document; real display and print verification pending. |
| Deployment | Not attempted | Explicit approval required. |

No real employee emails sent. No production employee records were used. All visible fixture names and `.invalid` emails are fictional. The screenshots with `fixture` filenames are **UI test evidence, not evidence of database connectivity**. The public landing screen was also rendered without configuration. There is no fixture-backed production mode.

## Reproduce

`npm test` executes dependency-free Node unit tests. `npm install && npm run build` must pass on a network-connected machine with the declared dependencies. Review `npm audit` and generate a lockfile there. Use a dedicated Supabase local instance (`supabase start`), then run the SQL suite from a shell using the local DB URL printed by `supabase status`:

```sh
psql 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' -v ON_ERROR_STOP=1 -f tests/database.sql
```

The suite refuses nonempty participant/admin tables, uses dummy users only, loops over 30 secure derangements, asserts lock and reset behavior, checks role and table access, simulates claim/failure/retry/delivery, and rolls back all rows. Do not run it in a populated or remote database. The test does not send mail.

The restricted-environment UI harness is included for reproducibility: `scripts/offline-preview.cjs` requires global TypeScript and local development React/ReactDOM UMD bundles via `REACT_UMD_PATH` and `REACT_DOM_UMD_PATH`. Run it once with default env and once with `SANTA_FIXTURE_MODE=1`, then run `python tests/browser_ui.py` with Playwright and Chromium installed. This is not the production build or a substitute for real integration. The test environment happened to provide React 16 UMD; its binaries are excluded from this delivery. The actual declared React version is 18.3.1.

## Go-live acceptance gate — all must pass before real records or email

1. Install/build/typecheck/audit; apply the migration on a disposable Supabase instance; run the SQL suite. Review RLS and all security-definer grants independently. Confirm `service_*` RPCs are not callable by authenticated/anonymous users.
2. Verify admin bootstrap and actual password sign-in; import both the five-row CSV and XLSX in separate empty test events. Test duplicate email, duplicate character, missing clue, organizer exclusion, 2-person and 5-person derangements, invalid file, formula and size rejection, Excel/CSV exports and print. Verify rollback of a failed import and row edits. Provision test Auth accounts without invitations.
3. With actual employee JWTs, inspect network responses and attempt direct REST selects from every confidential table, admin RPC calls, organizer Edge Function calls, attempts to impersonate a different employee, and unauthenticated calls. Expected: only safe own character/clue/event after lock. An outsider/removed employee must be denied; draft data must be hidden. Confirm browser storage never includes mappings. Test OTP capture with local test inbox, signout, expiry and refresh. Test a real browser at 390px, tablet and desktop widths.
4. Verify concurrent assignment generate/lock/import/reset operations cannot corrupt the mapping. Verify gift updates, audit records and clear roster. Confirm no online individual reveal route and manual TV sequencing. Test full screen on the actual 16:9 TV, keyboard controls, long clues and final screen.
5. With separate approval and a test-only sender/inbox, enable `ENABLE_TEST_EMAILS`, test verified Resend sender, provider rejection, accepted response, actual delivered webhook, duplicate/replayed webhook, out-of-order event, network uncertainty and safe reconciliation. Test recipient privacy and a batch using only authorized test addresses (or Resend's designated test addresses, not actual employees). Do not enable `ENABLE_LIVE_EMAILS` yet. Independently verify SMTP-based OTP email delivery and Auth rate limits on the approved test project.
6. Confirm the organizer email/name, exact event time (currently assumed 18:00 IST), gift budget, approved employee spreadsheet, sender domain, event display settings and retention policy. Obtain approval to deploy. Run staging smoke checks, then obtain separate approval to enable/send employee missions. Keep logs and private exports restricted.

## Scope decisions / gaps

- Dedicated single-event DB; reset and roster clear support reuse, but a fully archived multievent system is not implemented. Email status records are retained across reset, with association removed; full historical mapping should be privately exported if needed.
- UI uses responsive custom CSS, inline SVG, glyph icons and CSS motion instead of Tailwind, Lucide and Framer Motion; no official 3DM logo supplied. No real TV hardware available. The app is not production-certified.
- Bulk sending is sequential in an open organizer tab. It can resume using eligible statuses; there is no durable background queue. Gift tracking is organizer/authorized HR-as-organizer, not a distinct restricted HR role. Event settings lock with assignments; reset to modify after release.
- Strong protections implemented but not verified in live infrastructure. Deployment, actual account provisioning, authentication, spreadsheet parsing, PostgreSQL migration execution, email delivery and webhook integration must be tested before use.
