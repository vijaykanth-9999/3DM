# Mystery Santa 2026 - dedicated sender setup

The organizer dashboard uses Add people (name, email, character name, clue), Shuffle names, Send emails. The employee email never inserts the receiver's actual name, only the assigned character/clue. Review supplied clues for accidental spoilers. Gift budget: minimum INR 500; no boring mugs, pens or Bella Vita perfumes. HR gift deadline December 23, 2026; celebration December 24, 2026. Scratch-card reveal is outside the application.

Sender fixed server-side to 3dmsecretsanta@gmail.com. No use of personal employee mailbox. Gmail OAuth token refresh and verified email identity check must succeed before sending. Send-only Gmail scope plus email identity scope. No mailbox-read scope required. OAuth secrets go in Supabase Edge Function Secrets, never in browser code or git.

1. Sign into Google Cloud Console with the dedicated Gmail account, create a project and enable Gmail API.
2. Configure Google Auth Platform Branding, Audience (External, add the dedicated account as test user), and Data Access (Gmail send + userinfo.email). Create a Web application OAuth client with redirect URI https://developers.google.com/oauthplayground.
3. Open OAuth 2.0 Playground, settings -> use your own OAuth credentials; enter the new client ID/secret. Authorize https://www.googleapis.com/auth/gmail.send and https://www.googleapis.com/auth/userinfo.email, selecting only the dedicated account. Exchange authorization code for tokens.
4. Copy client ID, client secret and refresh token directly into Supabase Edge Function secrets GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN. Do not paste into chat. Google OAuth external Testing refresh tokens generally expire after 7 days; reauthorize before expiration. Do not share OAuth tokens. Keep ENABLE_LIVE_EMAILS=false. Organizer-only fictional sample testing is explicitly approved in the backend, limited to the designated organizer inbox; use DISABLE_ORGANIZER_TEST_EMAILS=true to stop testing. The previous ENABLE_TEST_EMAILS flag is superseded. Do not enable employee delivery.
5. Use Send emails -> Check Gmail setup to verify the authorized account without sending. Preview sample design and individual emails. Employee sending remains hard-disabled in code until explicitly approved and safely enabled. Provider acceptance is not a delivery receipt. Never automatically retry an uncertain Gmail send; inspect the Sent folder.

Existing database rows and locked matches are preserved, and all production email delivery is disabled. Do not run standalone baseline migrations on the hosted database.

## Sample test

Send emails → Send sample test → type SEND TEST to send one fictional sample to the designated organizer inbox. No real participant data or assignment IDs are used, and no participant email status changes. No test is sent automatically. Verify receipt manually before approving live employee delivery.

## Pairing rules and mini shuffle

On Shuffle names, add two people as an exclusion to block both assignment directions. Avoid mutual matches is on by default: A→B and B→A is forbidden. For two participants only, disable that option to permit their unavoidable mutual match. Rules are stored privately, and adding/removing rules does not automatically redraw assignments. Violations are highlighted and prevent locking. Mini Shuffle swaps two or rotates three selected givers' existing receivers, preserving everyone else's assignments and the one-to-one mapping. If no safe swap is possible, try another selection. If many constraints prevent a full random draw after 512 attempts, review the exclusions or retry; no previous matches are lost. These controls are disabled once confirmed or an email attempt exists for the current draw. Deleted participants' rules are removed automatically. Organizer-only; no employee email content changes.
