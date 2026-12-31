# Architecture

This document is for future maintainers and coding agents. After reading it, you should be able to safely change the app without breaking the send-once guarantee, leaking secrets, or mixing server-only code into browser routes.

## Product Shape

Training Communications Studio is a single-user, local-first SvelteKit app. It is not a hosted service. Each instructor or training provider runs their own installation with their own local SQLite database, SMTP account, admin password, and optional AI endpoint.

The core workflow is:

1. Create reusable contacts.
2. Create reusable course types.
3. Create dated class sessions.
4. Enroll contacts into class sessions.
5. Create templates with variables.
6. Preview a scheduled class email for every recipient.
7. Mark the scheduled email ready to send.
8. Send each recipient exactly once after the scheduled time.

## Runtime Architecture

The app is a SvelteKit Node application.

- Browser pages render forms and lists for each workflow.
- Server actions validate form data and call server modules.
- The repository module owns all SQLite reads and writes.
- The background scheduler wakes up every minute inside the Node process.
- SMTP delivery happens only from server-side code.
- Optional IMAP reply sync runs from server-side code and only imports replies
  to outbound messages already recorded by the app.
- Optional AI drafting calls an OpenAI-compatible endpoint from server-side code.
- Optional external event ingestion may import contacts, classes, and class
  enrollments from a user-configured source.
- Optional local MCP agent access exposes workflow-shaped tools for AI assistants. MCP must stay local-only, settings-governed, confirmation-gated for send actions, and must not expose SQL, database file paths, generic filesystem access, or decrypted secrets.
- Optional Electron desktop packaging wraps the existing SvelteKit Node server. The desktop shell starts the local server on `127.0.0.1`, opens an app window, and stores packaged-app runtime data under the user's OS app-data directory unless environment variables override it.

Keep server-only modules under the server library area. Browser components should receive data from page loads and submit forms to server actions.

The useful boundary test is: if behavior needs secrets, persistence, SMTP, AI, sessions, or background execution, it belongs in a server module or page server action. If behavior is deterministic formatting or rendering that can safely run in the browser, it can live in shared code.

## Route Model

Routes are split by user workflow:

- Dashboard: operational overview and scheduled-send readiness.
- Contacts: reusable student records.
- Classes: course types, sessions, and enrollments.
- Templates: template creation and AI drafting.
- Scheduled Emails: class email preview, scheduling, delivery detail, and retry.
- New Email: direct email composer.
- History: searchable outbound history across direct and scheduled emails.
- Settings: searchable collapsible SMTP, reply sync, AI, scheduler, remote access, agent access, vocabulary, and password controls.
- Setup and login: first-run password setup and authentication.

Avoid rebuilding this as one large page. The route split keeps each workflow small enough to reason about and test.

Page-specific form actions should stay in the owning page server file. Shared behavior should move to server modules only when another route needs it, when it needs direct tests, or when it owns a cross-cutting concern such as SMTP, settings, authentication, repository access, or AI.

Settings are searchable, collapsible, and grouped by operational concern. Saving one settings group should not rewrite unrelated settings groups. Secret inputs follow the same rule across settings: a blank secret field keeps the existing encrypted value.

## Operator Visibility Contracts

The app must answer the instructor's operational questions directly in the UI. Do not rely on hidden database state, dropdown-only information, or per-contact drilldowns for core send safety.

Required visibility:

- Dashboard must show whether automatic scheduled sending is ready, blocked, or paused, including scheduler enabled state, SMTP completeness, email test mode, due scheduled-email count, and the next scheduled send.
- Course email schedules define automatic class emails. Saving course emails must create, update, or remove unsent scheduled email records across existing classes of that course type, while preserving already-sent history.
- Class detail must show both automatic course emails and concrete scheduled email records for that class. The instructor must be able to see what will send, when it will send, ready/draft state, source, template, and recipient/send counts.
- Class detail must show per-student prep state using global prep tasks plus course-specific prep tasks.
- Scheduled email detail must distinguish class time from send time and show recipient send status.
- History must provide a complete outbound email history across direct and scheduled email sends, not only contact-specific history.
- History must show imported replies under the outbound email they replied to.
  It must not act like a general inbox reader.
- Test audit navigation is visible only while email test mode is enabled. Direct URL access may show historical redirected test emails, but the page must clearly state when test mode is off.
- Settings must use searchable collapsible sections and grouped forms. Changing one settings group must not resave unrelated groups.
- The AI endpoint is deployment configuration (`SCUBA_EMAIL_AI_BASE_URL`, an OpenAI-compatible `/v1` base URL), not an app setting. Requests always use model `auto` so the endpoint's gateway picks the model; the UI must not let users enter an endpoint, model, or API key. Settings keep only the AI on/off and vision switches.

When adding UI for sending, scheduling, settings, or AI, add or update tests for these visibility rules where practical. If the rule is implemented through Svelte markup, prefer extracting a small pure helper when that makes the contract cheap to test.

## Data Model

SQLite is the source of truth.

Main tables:

- Contacts store reusable student details and do-not-email state.
- Course types store reusable class categories.
- Class sessions store dated course instances.
- Enrollments connect contacts to class sessions.
- Templates store subject and body text.
- Campaigns store one scheduled email for one class/template pair. The name is internal compatibility vocabulary.
- Campaign deliveries store recipient-level send status.
- Communications store one outbound email history row per recipient for direct and scheduled email sends. The name is internal compatibility vocabulary.
- Communication replies store IMAP messages that match an outbound
  communication `Message-ID`. They are shown under the matching outbound
  email, not as a full mailbox archive.
- Checklist items store global and course-specific prep requirements. The name is internal compatibility vocabulary.
- Enrollment checklist completions store per-student prep state for a class.
- Settings store app configuration and encrypted secrets.

The repository creates tables on startup if they do not exist. Schema changes should be made deliberately and covered by repository tests.

Repository responsibilities are split by role:

- The schema module creates tables and performs additive migrations.
- Repository domain modules hold SQL for contacts/classes, templates, scheduled emails, communication history, course email schedules, and settings.
- Row mappers translate SQLite rows into app objects.
- The repository index exposes the public repository surface used by routes and server helpers.

Do not put SQL in route actions or browser components. Add public repository methods for new persistence operations so tests can exercise them without SvelteKit request plumbing.

## Send-Once Invariant

The most important behavioral invariant is:

Successful campaign deliveries must not be sent again.

The app enforces this in two ways:

- Campaign deliveries are unique by campaign and recipient.
- Delivery planning excludes recipients who already have a successful delivery for the campaign.

When changing scheduling or delivery code, preserve this rule. Failed
deliveries may retry only through bounded retry state on the same delivery row.
Successful deliveries remain terminal for automatic sends, manual sends, agent
actions, course-default updates, and retry recovery.

Campaign send attempts are tracked in `delivery_attempts`. Claiming a delivery
increments `attempt_count`, creates an attempt row, and moves the delivery to
`sending` before SMTP is called. SMTP acceptance finalizes the same attempt and
marks the delivery `sent`. Transient SMTP failures move the delivery to
`retry_scheduled` until the retry limit is reached. Permanent and unknown
failures move to `needs_attention`.

Direct-email sends use `send_operations` and `send_operation_recipients` to
prevent duplicate preview commits from resending the same batch.

## Template Rendering

Templates use double-brace variables such as `{{firstName}}` and `{{courseName}}`.

Rendering is intentionally simple:

- Variables are plain names.
- Missing values render as empty strings.
- Preview reports missing variables before sending.
- Conditional template logic is not supported yet.

Saved links are web addresses the instructor stores once in Settings, in the
`links.saved` setting. Each has a fixed placeholder ending in `Link`, such as
`{{waiverFormLink}}`, that does not change when the link is renamed. Values are
read at preview and send time, so an updated address applies to every unsent
email. A link cannot be deleted while a template uses it, and a template cannot
be saved with a placeholder that is neither a template field nor a saved link.

Previews show one recipient at a time through `src/lib/EmailPreview.svelte`,
with problems from all recipients listed first. The preview adds the signature
for display only, because the mailer adds it when sending.

Keep rendering deterministic. Do not add AI behavior or network calls to template rendering.

## Background Scheduler

The scheduler starts with the SvelteKit server unless disabled by environment variable. It checks for due scheduled emails once per minute.

A scheduled email is eligible only when:

- Scheduled sending is enabled.
- Outbound email is not paused by the kill switch.
- The scheduled email is marked ready to send.
- The scheduled time is now or in the past.
- The recipient does not have a successful delivery record for that scheduled email.
- The delivery is a pending first attempt, or a retry-scheduled transient
  failure whose next retry time is due and whose attempt count is still under
  the automatic retry limit.

A due scheduled email whose template uses a saved link that does not exist is
held. The scheduler skips it before claiming a delivery, so no attempt is used,
and sends it on the next run after the link is saved. Held emails with unsent
recipients appear on the dashboard and the scheduled email page. Other blank
template fields do not hold an email.

If the app process is not running, scheduled emails cannot send. This is expected for a local app.

## SMTP Delivery

SMTP settings are configured by the user. The app sends individual messages, one recipient at a time.

Outbound email history is tied to the recipient contact. Direct-email sends
record one communication per accepted or failed send. Scheduled-email retries
record one canonical communication for the campaign delivery, keeping the
rendered subject/body snapshot once and updating attempt and failed-send counts
as retry attempts finish. Do not duplicate the full rendered body for every
scheduled retry.

Every SMTP path goes through the outbound safety gate before provider delivery.
The gate enforces the operator-visible kill switch, direct-email recipient cap,
per-minute and per-hour attempt limits, batch pacing, and manual/MCP throttles.
The default limits are 12 direct recipients, 5 seconds between recipients, 10
attempts per minute, and 50 attempts per hour. Settings may loosen those values
only up to the documented hard caps.

Accepted outbound messages should include an app-generated `Message-ID` in the
SMTP payload and the communication row. Reply sync depends on that ID rather
than provider-specific SMTP response IDs.

Local Proton Mail Bridge is the only supported self-signed SMTP case. The
setting is honored only for loopback hosts, with an existing `127.0.0.1:1025`
configuration recognized during upgrade. Remote SMTP hosts must always retain
certificate verification.

Do not expose SMTP secrets to the browser. Do not log decrypted SMTP passwords. If adding diagnostics, report configuration status without printing secrets.

Email test mode reroutes outbound messages to the configured safe recipient and records audit data. Automatic scheduled sends are paused while test mode is enabled. Preserve both behaviors when changing mail delivery.

## Reply Sync

Reply sync is optional and IMAP-only. It connects to the configured inbox,
opens `INBOX` read-only, fetches recent messages, and imports only messages
whose `In-Reply-To` or `References` headers match a non-empty outbound
communication `Message-ID` stored by this app.

Reply sync must not mark messages read, move messages, delete messages, tag
messages, or import unrelated inbox mail. Background polling is enabled by
default once IMAP settings are complete, but the user can turn polling off and
run a manual sync from Settings.

Do not log specific reply sync details. Avoid sender addresses, subjects,
message bodies, mailbox names, UIDs, Message-IDs, usernames, hosts, or
credential details in logs. User-visible errors should stay generic and point
the user back to IMAP settings.

Local Proton Mail Bridge is the only supported self-signed IMAP case. The
setting is honored only for loopback hosts, with the existing Bridge
`127.0.0.1:1143` configuration recognized during upgrade. Remote IMAP hosts
must always retain certificate verification. Attach an IMAP client error
listener so a failed background connection cannot terminate the Node process.

## AI Drafting

AI assistance is optional and must remain optional.

The app expects an OpenAI-compatible chat completions endpoint. AI can draft template text, but it must not mark scheduled emails ready, schedule emails, or send email.

The drafting instructions live in `src/lib/server/email-draft-prompt.ts`. They
list only the placeholders the email can fill in: class templates get class
fields, and direct emails get recipient fields. Saved links are offered by name
and placeholder, never by address. A draft that uses any other placeholder is
rejected with a visible error.

Do not make the app depend on a remote AI service for core workflows.

AI response parsing should fail closed with a user-visible error rather than silently inventing contacts, templates, or send instructions. Do not log API keys or decrypted settings while debugging AI calls.

## Local MCP Agent Access

Agent access is optional and local-only. It is an app workflow interface for trusted local assistants, not a security boundary around the filesystem. App permissions can deny MCP tools, but they do not protect against runtime database or file access already granted to a coding agent by the operating environment.

The MCP surface currently includes orientation, scheduler readiness, navigation, agent capabilities, contacts, classes, templates, direct email prepare/commit, and send-due scheduled email prepare/commit tools. Scheduled-email creation tools are intentionally deferred.

Schedule and send actions must return an approval packet from `prepare_*` and require exact confirmation text in the matching `commit_*` tool. Commit tools must revalidate state and call existing server helpers rather than duplicate send loops.

MCP responses must not expose raw SQL, SQLite database paths, decrypted SMTP or AI secrets, admin password hashes, session tokens, or generic filesystem access. Add repository methods and workflow helpers when an MCP tool needs data.

## External Event Ingestion

External event ingestion is optional and provider-neutral. The app may support
user-configured transports, but the domain model is the event contract in
`docs/EXTERNAL-EVENTS.md`, not any specific message bus or deployment.
The local transport adapter is NATS and is enabled only through environment
configuration.

The first supported event types are `contact.upsert`, `class.upsert`, and
`class_user.upsert`. They are inbound data-entry suggestions only. They must not
send email, mark scheduled emails ready, create scheduled emails without instructor review, or
change SMTP, Microsoft OAuth, AI, admin, or security settings.

Implement ingestion behind a server-side adapter boundary. Route and repository
code should depend on generic event types and validation results, not on a
provider-specific client. Invalid events should fail closed into diagnostics or
reviewable errors instead of being partially applied.
Normal repository duplicate detection still applies to imported contacts and
classes so manual entry and imports share the same identity rules.

## Authentication And Secrets

The app is single-user per installation. The admin password is required before using the app.

Optional external sign-on is single-user sign-on only. It links one Google or
Microsoft Entra ID identity to the installation and then creates the same local
session used by password login. It does not add users, roles, teams, invites,
account management, or hosted authentication. Provider credentials are
installation-owned settings. Sign-on must not store provider access tokens or
refresh tokens.

A hosted limited-user deployment may instead enable the shared
`@myers-gh1328/owner-oidc` outer authentication layer. This deployment-owned
mode is tenant-pinned and authorizes only explicit Entra object IDs. It handles
its own `/auth/login`, `/auth/callback`, and `/auth/logout` routes before
SvelteKit application routing, leaves only `/healthz` public, and bypasses the
inner local-password routing only after a verified owner session. Its client
credential, object-ID allowlist, and independent session-signing secret are
runtime secrets/configuration and are never persisted in the application
database. Disabling the deployment flag restores the inner authentication
path.

Secrets are encrypted before storage using the app secret. The app secret must be changed before remote exposure.

Sensitive values include:

- Admin password.
- SMTP password.
- Session tokens.
- Student contact data.

Never log decrypted secrets. Never commit the data directory.

Runtime environment names such as `SCUBA_EMAIL_DB`, `SCUBA_EMAIL_APP_SECRET`, and the default `scuba-email.sqlite` filename remain compatibility names. Do not rename them opportunistically while changing product-facing copy.

## Remote Access

Remote access is provider-neutral. The app does not call Cloudflare, Tailscale, or reverse-proxy APIs.

The app provides settings that make remote access understandable:

- Public base URL.
- Remote-ready mode.
- Trusted proxy mode.
- Secure-cookie environment setting.

Only enable trusted proxy headers when the proxy or tunnel is the only public path to the app.

## PWA Updates

The browser shell uses the shared `@myers-gh1328/pwa-lifecycle` package to own
service-worker registration and present an explicit Update/Later prompt when a
replacement worker is waiting. Updates never activate automatically. Accepting
the prompt sends `SKIP_WAITING`; controlled tabs reload after the replacement
worker takes control. The service worker continues to own only static asset
caching and must not cache API responses or private application data.

## Desktop Packaging

Desktop packaging is additive. It must not replace the server deployment path used by `npm run build`, `node build`, or `npm run deploy:local`.

The Electron main process lives under `electron/`. It launches the SvelteKit adapter-node output from `build/index.js` using the Electron runtime as Node, waits for the local HTTP server, and loads that local URL into a desktop window.

Desktop builds use:

```bash
npm run desktop:build
npm run desktop:dist
npm run desktop:dist:win
npm run desktop:dist:mac
npm run desktop:dist:linux
npm run desktop:dist:all
```

Packaged desktop defaults:

- Windows installer: NSIS `.exe`.
- macOS installer: `.dmg`.
- Linux installers: `.AppImage` and `.deb`.
- Runtime data directory: the app's OS-specific user-data directory, with `SCUBA_EMAIL_DATA_DIR` and `SCUBA_EMAIL_DB` still taking precedence.

Scheduled sending works while the desktop app is running. If a future change adds tray or background-service behavior, it must preserve send-once delivery, test-mode blocking, and explicit ready-to-send requirements.

## Testing Strategy

The test suite should protect core behavior, not incidental markup.

Current important coverage:

- Template rendering and missing-variable detection.
- Delivery planning and send-once behavior.
- SQLite repository behavior for contacts, class history, campaigns, and deliveries.
- Direct email preview-token enforcement and communication recording.
- SMTP test mode, signatures, and provider message handling.
- AI response parsing and disabled-endpoint behavior.
- Auth routing for setup, login, and authenticated pages.

Add tests when changing:

- Template variable behavior.
- Scheduled email eligibility.
- Delivery retry behavior.
- SQLite schema or repository methods.
- Secret handling.
- Auth/session behavior.
- SMTP test mode or direct email send behavior.
- AI parsing, optional endpoint behavior, or image roster extraction.

Before claiming work is complete, run:

```bash
npm test
npm run check
npm run mcp:build
npm run mcp:smoke
npm run build
```

## Extension Guide

Use these defaults when adding features:

- CSV import should create reusable contacts and avoid duplicate emails when possible.
- Attachments should be added at the template or campaign layer, not inside template rendering.
- Multi-user support requires a real users table, ownership checks, and audit decisions. Do not bolt roles onto the current single-user auth casually.
- Provider-specific remote access setup belongs in docs unless the app truly needs provider API integration.
- More template features should keep preview and missing-variable validation understandable for instructors.

## Common Failure Modes

- Sending the same successful campaign delivery twice.
- Exposing decrypted secrets through load data sent to the browser.
- Making scheduled sending depend on the browser being open.
- Adding a route action that bypasses preview or ready-to-send checks for scheduled emails.
- Letting AI-generated text send without user review.
- Committing local SQLite data.

When in doubt, protect student data and require explicit instructor review before sending email.
