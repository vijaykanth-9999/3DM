# Mystery Santa 2026 - dedicated sender setup

The organizer dashboard uses Add people (name, email, character name, clue), Shuffle names, Send emails. The employee email never inserts the receiver's actual name, only the assigned character/clue. Review supplied clues for accidental spoilers. Gift budget: minimum INR 500; choose thoughtful, innovative and creative gifts. HR gift deadline December 23, 2026; celebration December 24, 2026. Scratch-card reveal is outside the application.

Sender fixed server-side to 3dmsecretsanta@gmail.com. No use of personal employee mailbox. Gmail OAuth token refresh and verified email identity check must succeed before sending. Send-only Gmail scope plus email identity scope. No mailbox-read scope required. OAuth secrets go in Supabase Edge Function Secrets, never in browser code or git.

1. Sign into Google Cloud Console with the dedicated Gmail account, create a project and enable Gmail API.
2. Configure Google Auth Platform Branding, Audience (External, add the dedicated account as test user), and Data Access (Gmail send + userinfo.email). Create a Web application OAuth client with redirect URI https://developers.google.com/oauthplayground.
3. Open OAuth 2.0 Playground, settings -> use your own OAuth credentials; enter the new client ID/secret. Authorize https://www.googleapis.com/auth/gmail.send and https://www.googleapis.com/auth/userinfo.email, selecting only the dedicated account. Exchange authorization code for tokens.
4. Copy client ID, client secret and refresh token directly into Supabase Edge Function secrets GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN. Do not paste into chat. Google OAuth external Testing refresh tokens generally expire after 7 days; reauthorize before expiration. Do not share OAuth tokens. Keep ENABLE_LIVE_EMAILS=false. Organizer-only fictional sample testing is explicitly approved in the backend, limited to the designated organizer inbox; use DISABLE_ORGANIZER_TEST_EMAILS=true to stop testing. The previous ENABLE_TEST_EMAILS flag is superseded. Do not enable employee delivery.
5. Use Send emails -> Check Gmail setup to verify the authorized account without sending. Preview sample design and individual emails. Employee sending remains hard-disabled in code until explicitly approved and safely enabled. Provider acceptance is not a delivery receipt. Never automatically retry an uncertain Gmail send; inspect the Sent folder.

Existing database rows and locked matches are preserved, and all production email delivery is disabled. Do not run standalone baseline migrations on the hosted database.

## Sample test

Send emails → Send sample test → type SEND TEST to send one fictional sample to the designated organizer inbox. No real participant data or assignment IDs are used, and no participant email status changes. No test is sent automatically. Verify receipt manually before approving live employee delivery.

## Pairing rules

On Shuffle names, add two people as an exclusion to block both assignment directions. Avoid mutual matches is on by default: A→B and B→A is forbidden. For two participants only, disable that option to permit their unavoidable mutual match. Rules are stored privately, and adding/removing rules does not automatically redraw assignments. Violations are highlighted and prevent locking. Use Shuffle again to create a new full draw that respects the saved rules. If many constraints prevent a full random draw after 512 attempts, review the exclusions or retry; no previous matches are lost. Rules are disabled once confirmed or an email attempt exists for the current draw. Deleted participants' rules are removed automatically. Organizer-only; no employee email content changes.

## Post-send results mode

Settings → Post-send results mode is on by default. The switch is persisted server-side and remains available when the draw is locked. Once the first real employee email attempt exists (including pending reconciliation or failure), the previous People and Shuffle steps are disabled, shuffle/reset controls are hidden, and the backend refuses reset while the mode is on. During partial delivery, the Delivery status page shows gift givers and receivers and retains pending-send, retry, Gmail check and reconcile actions. After all current employee emails have provider acceptance records, the only workflow page is a read-only Results table (names, receivers, characters, statuses and send timestamps); Settings and Refresh remain available. Test emails do not activate this mode. Turning it off restores normal navigation, but never unlocks assignments, changes any email state, recalls emails or enables employee sending. Intentional reset is still subject to existing explicit confirmation and unresolved-send safeguards.

## 3DM brand reference

The Christmas theme retains forest green, burgundy, antique gold and ivory. The agency site's blue-and-yellow identity is restricted to the actual company logo lockup and subtle brand accents. Public brand assets are served from the app itself, never with per-recipient URLs. Reference: https://3dm.agency/. The current website's raster logo was not extractable, so the actual company-published blue-and-yellow logo from the 2021 IssueWire press release is vendored locally (https://www.issuewire.com/2-young-entrepreneurs-taking-full-charge-of-hyderabads-digital-space-1701460340717749). The build crops the original artwork and generates the dashboard lockup, favicon and email logo without external requests. If an email client blocks remote images, the plain-text 3DM branding and accessible image alt text remain.
