# Email-only participant workflow

As of December 11, 2026, the organizer signs in using the existing organizer account. Employees do not have a website account, an OTP sign-in, or a dashboard. Their individual message includes the assigned character, complete clue, deadline, budget, and reveal information. No link or login is required. The recipient identity remains confidential. The live migration restricts my_portal to organizers, legacy employee RPCs remain revoked, and the organizer Edge Function no longer provisions employee users.

Existing participants, assignments, email history, and Auth accounts were preserved. Old employee accounts do not have access to event data. The existing email-sending policy still blocks live employee sends; the Resend sandbox test is restricted to the designated organizer. A verified sending domain or another approved sending account and separate authorization are required for production email. Do not recreate the hosted database from the local baseline.

## Scope update

The organizer workspace handles participant/character import, secure assignment generation, locking, email previews and delivery, private mapping export, and event settings. TV presentation and gift tracking are removed. The scratch-card reveal is handled outside the app. Keep gift deadline and budget in the email. Legacy tracking tables are retained for data safety; no new gift updates are needed. Do not use the employee's personal work mailbox as sender. Configure a separate authorized event email account; employee delivery remains disabled pending setup and explicit approval.

## Classic Secret Santa update

Current workflow: Add people (name and email only), Shuffle names, confirm, Send emails. Each person receives only their own actual gift receiver's name, gift budget and deadlines. Existing character-owner rows are retained as internal mapping keys; new people receive an internal unique placeholder automatically. No character or clue fields appear in the organizer UI, exports or emails. Existing locked matches and history are preserved. The new event email account is not yet configured; actual employee sends remain disabled.

## Latest scope: Mystery Santa restored

See docs/MYSTERY-SANTA.md for the current workflow and dedicated Gmail setup. This supersedes the earlier classic/direct-name version. No employee login, gift tracking or TV reveal.
