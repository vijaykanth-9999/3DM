# Live integration handoff - 11 December 2026

The live database is already configured for 3DM Secret Santa 2026. The supplied `.env.local` contains only the live URL and publishable (browser-safe) key. No service-role key, Resend secret, or password is included.

## Start on Windows

Extract this bundle to a separate folder; do not overwrite the existing working repository without comparing changes. Install Node.js 22 LTS if necessary. Double-click `START-WINDOWS.cmd` or run `npm install`, `npm test`, `npm run build`, then `npm run dev`. Open http://127.0.0.1:5173. The script installs dependencies and checks the build before starting; it makes no deployment or email request.

**Do not run `supabase db push` or `supabase db reset` against the live project from this bundle.** The original `supabase/migrations/202612110001_initial.sql` is a standalone baseline for a disposable local database. The live project had its own pre-existing migrations; those were preserved and adapted in place. For future migration development, reconcile the remote migration history with the local repository before pushing any SQL (use the CLI's migration listing/pull/diff workflow). No database reinitialization is necessary.

## Verified live project

- Project reference: `jjzxzswbxucagcchlffu`.
- Dashboard: https://supabase.com/dashboard/project/jjzxzswbxucagcchlffu
- 10 tables, all RLS enabled; all public/browser role direct table reads and inserts denied.
- Five migration records, including `santa_application_compatibility` and `santa_index_cleanup`.
- 17 application RPCs installed; sensitive implementation functions moved behind invoker wrappers; legacy browser RPC paths revoked.
- SQL integration test with five fictional `.invalid` employee addresses passed, including 30 secure derangements, duplicate/missing-field validation, organizer exclusion, assignment locking/reset, gift tracking, employee/outsider/anonymous permission checks, and simulated email claim, retry and delivery bookkeeping. A second rollback-only test verified that draft clues are hidden before lock. All synthetic data was rolled back; live roster, assignments, auth users and email history remain empty.
- Anonymous event_info SQL call returned the correct public event settings.
- Final security advisors: no WARN/ERROR findings. Two INFO notices are intentional deny-by-default RLS on webhook_events and admin_rate_limits. Final performance advisors: only unused-index INFO notices on the empty project; retain those indexes for production use.
- Local unit tests: 14 passed, 0 failed. Full npm install/build and direct HTTPS API tests remain unverified due to DNS failures in the chat execution environment. Earlier fixture-based browser tests are not live API tests.

The live gift budget is INR 1,000-1,500; gift deadline is 23 December 2026 and celebration is 24 December 2026 at 18:00 IST (time previously assumed, not explicitly confirmed). Existing event sender is `3DM Secret Santa <santa@3dmagency.com>`; a configured address does not establish that Resend has verified the domain.

## Authorized Edge Function deployment update

Both `organizer` and `resend-webhook` version 1 were deployed to the live Supabase project and their ACTIVE status and JWT configuration were confirmed via the management API. `organizer` requires a JWT and checks the user and organizer role. The webhook requires a valid provider signature rather than a user JWT. The first organizer bundling attempt failed because cdn.sheetjs.com was inaccessible; the deployed implementation uses pinned ExcelJS 4.4.0 and csv-parse 5.6.0 instead. The local source includes the equivalent parser implementation and hard-coded `EMAIL_SENDING_APPROVED=false` gate in addition to the existing environment flags. A later authorized deployment must deliberately enable that gate as well as the appropriate environment flag. Both mission email and organizer test sends are currently blocked. No emails were sent. The published function bundles use the shared helper next to the entrypoint; the local source uses the standard `_shared` folder. The underlying shared behavior is unchanged.

All 14 local core unit tests were rerun and passed. Deployment status is not proof of successful execution: live HTTPS requests, authenticated Excel/CSV import/export, actual Auth OTP, and delivery remain unverified. The environment still cannot resolve npm or the Supabase API hostname. Run `CHECK-LIVE.cmd` (or `node scripts/smoke-live.mjs`) to check public event info, anonymous organizer rejection, and unsigned webhook rejection without logging in or sending emails.

## Remaining account actions

1. Open https://supabase.com/dashboard/project/jjzxzswbxucagcchlffu/auth/users and create the approved Auth account `vijaykanth2023@gmail.com` using Add user > Create new user, a strong password you choose privately, and Auto Confirm User. Do not send an invitation. Tell the assistant when the account exists; the assistant can then bind the organizer profile and verify the role directly in the live database. The supplied `scripts/bootstrap-admin.sql` is prefilled for this address if needed. No password is included.
2. Disable public signups in hosted Auth, keep email confirmation required, and configure the Magic Link/OTP template from `supabase/templates/otp.html` (`{{ .Token }}`). Configure allowed localhost URL and later the final approved HTTPS URL. Hosted Auth settings cannot be edited by the currently connected database tools.
3. Create a Resend account and verify a company-controlled sending domain. Obtain approval from the domain administrator for DNS records. Create a restricted sending key and configure `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_WEBHOOK_SECRET` in Edge Function secrets. Webhook URL: https://jjzxzswbxucagcchlffu.supabase.co/functions/v1/resend-webhook. Keep test and employee send flags false. Configure verified SMTP and the OTP template before employee logins are tested. No Resend account is connected or verified.
4. Netlify: the build command, publish directory, redirects and security headers are in `netlify.toml`. Configure the public URL and publishable key from `.env.local` in Netlify build environment. Do not upload backend secrets. After a site is created, add its exact HTTPS origin to `APP_ORIGINS` in Supabase Edge secrets, configure Auth Site URL/redirects, and run a full build and authenticated smoke test. No Netlify account/site is connected in the current environment; no frontend site has been published.
5. Once the approved organizer can log in, verify both file imports with synthetic fixtures in a controlled test environment, test provisioning and OTP, and verify signed webhook/Resend integration after separate email-test approval. Do not import real employee data until the privacy checks pass.

The live database and Edge deployment are in place. The application is not certified production-ready. The original Windows folder has not been modified. No real employee data or email has been used. No secret API keys or passwords belong in this chat or archive.

## 22:18 IST handoff update

Organizer profile for `vijaykanth2023@gmail.com` was created and the organizer role was verified using SQL role simulation. The organizer password is set by the owner, not included here. The user reports that Resend sandbox secrets were saved; their contents and validity have not been independently verified. Organizer function v3 adds an authenticated, read-only integration status action. In Email studio choose **Check integration** to see presence flags, not credential values. The hard email gate remains false; the sandbox sender is for testing only. No test or employee email has been sent. The production sender setting was not changed.

For deployment on Windows, extract this updated archive into a new folder and run `BUILD-AND-DEPLOY-WINDOWS.cmd`. The script runs install, unit tests, production build, and public HTTPS smoke checks before opening Netlify Drop. Sign in, drag only the `dist` folder into the new site drop area, then provide the resulting HTTPS URL. `_headers` and `_redirects` are copied into the built output. Do not drop the source folder or any secrets. The URL must be added to Supabase `APP_ORIGINS` and Auth settings before the organizer Edge workflow is tested. Local npm install and HTTPS checks remain blocked in the assistant environment, so the Windows build and smoke tests are not yet verified. No website has been deployed.
