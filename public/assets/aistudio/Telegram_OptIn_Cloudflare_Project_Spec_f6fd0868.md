# Consent-Based Telegram Customer Verification
## Cloudflare Workers + Node.js + Google AI Studio

**Project status:** Safe implementation specification  
**Deployment target:** Cloudflare only  
**Frontend:** React + TypeScript  
**Backend:** Cloudflare Workers (JavaScript/TypeScript with Node.js compatibility)  
**Database:** Cloudflare D1  
**Background processing:** Cloudflare Queues + scheduled Worker  
**File storage:** Cloudflare R2 (optional, for generated exports)  
**Telegram integration:** Telegram Bot API webhook  
**App builder:** Google AI Studio Build mode  
**Source control:** GitHub

---

## 1. Important scope boundary

This project is designed to verify Telegram participation only when the phone-number owner has actively shared their own phone number with the project's Telegram bot or has otherwise explicitly opted in to this verification.

It must **not**:
- Generate arbitrary/sequential phone numbers from a prefix and range.
- Probe Telegram for accounts belonging to unknown people.
- Use MTProto/Telethon or `contacts.resolvePhone` / `contacts.importContacts` to enumerate phone numbers.
- Parallelize account-discovery requests, rotate accounts/IP addresses, or work around Telegram rate limits.
- Send private messages, marketing messages, invitations, or unsolicited messages to customers.

A customer's presence in a business database alone is not proof of consent to Telegram account discovery or marketing.

The bot can receive a contact shared by the user through Telegram's `request_contact` keyboard button. Store only the phone number and the minimum operational metadata needed. Do not store Telegram user ID, username, display name, profile photo, or other profile information.

---

## 2. User flow

1. Admin opens the web dashboard and creates a verification campaign.
2. Dashboard displays a unique campaign code and a link to the Telegram bot.
3. Customer opens the bot and presses **Share my phone number**.
4. Telegram sends the contact to the bot webhook.
5. Backend verifies that the shared contact belongs to the sender (the contact's `user_id` matches the sender's Telegram user ID), normalizes the phone number to E.164, and records the phone number as `telegram_confirmed`.
6. The system deduplicates phone numbers before inserting them.
7. Dashboard updates campaign progress.
8. When the campaign ends, the bot sends one completion notification to the configured admin chat.
9. Admin downloads an Excel file or a plain TXT file containing only confirmed phone numbers.

The bot should explain what information is collected, why it is collected, how long it is retained, and how the user can request deletion before asking for the contact.

---

## 3. Cloudflare architecture

```text
React + TypeScript dashboard
          |
          v
Cloudflare Worker API
          |
          +------ D1: campaigns, consent records, phone numbers
          |
          +------ Cloudflare Queues: asynchronous campaign jobs
          |
          +------ Telegram Bot API webhook
          |
          +------ R2: export files (optional)
          |
          +------ Telegram Bot API: admin completion notification
```

### Cloudflare components

| Component | Responsibility |
|---|---|
| Workers | API routes, dashboard backend, Telegram webhook |
| D1 | Campaigns, normalized phone numbers, consent timestamps, processing state |
| Queues | Durable asynchronous processing of opted-in records |
| R2 | Optional storage for generated XLSX/TXT exports |
| Cron Triggers | Cleanup expired exports and stale campaign state |
| Turnstile | Protect public web forms against automated abuse |
| Access or admin authentication | Restrict dashboard and export endpoints |

Cloudflare Workers are event-driven. Do not design this as one long-running Node.js process. Each request or queue batch should finish within the platform's execution model. Use Queues for durable asynchronous work.

### Node.js compatibility

Cloudflare Workers support a subset of Node.js APIs; they are not a full Node.js server. Use Web APIs where possible and test every npm dependency in the Workers runtime.

Official documentation:
- Workers Node.js compatibility: https://developers.cloudflare.com/workers/runtime-apis/nodejs/
- Workers runtime APIs: https://developers.cloudflare.com/workers/runtime-apis/
- Queues: https://developers.cloudflare.com/queues/
- D1: https://developers.cloudflare.com/d1/
- R2: https://developers.cloudflare.com/r2/
- Durable Objects: https://developers.cloudflare.com/durable-objects/
- Cron Triggers: https://developers.cloudflare.com/workers/configuration/cron-triggers/
- Workers secrets: https://developers.cloudflare.com/workers/configuration/secrets/

---

## 4. Telegram integration

Use the official **Telegram Bot API**, not a user account session or MTProto client.

- Bot API overview: https://core.telegram.org/bots/api
- `KeyboardButton.request_contact`: https://core.telegram.org/bots/api#keyboardbutton
- Webhooks: https://core.telegram.org/bots/api#setwebhook
- Bot FAQ: https://core.telegram.org/bots/faq

### Contact verification rules

- The customer must start the bot and press the contact-sharing button.
- Accept a contact only when the shared contact is the sender's own contact.
- Normalize and validate the phone number.
- Record the time and campaign identifier for the opt-in.
- Store only the normalized phone number and the minimum consent/audit fields.
- Never infer that a number has Telegram merely because it exists in the customer database.
- A user who does not interact with the bot remains `not_verified`; do not label them as having no Telegram account.

### Admin completion notification

Configure the admin to start the bot once and save the admin chat ID as a secret/configuration value. When a campaign completes, send one notification to that admin chat using `sendMessage`.

The bot must not attempt to initiate conversations with customers. Its only customer-facing action in this design is to respond to the customer's own interaction with the bot.

---

## 5. Data model

Suggested D1 tables:

### `campaigns`
- `id` — UUID
- `name`
- `status` — `draft | collecting | completed | cancelled`
- `created_at`
- `completed_at`

### `verified_numbers`
- `id` — UUID
- `phone_e164` — normalized phone number; unique
- `campaign_id`
- `consent_at`
- `source` — for example `telegram_contact_share`
- `created_at`

### `webhook_updates`
- `update_id` — unique Telegram update ID, to prevent duplicate webhook processing
- `processed_at`

Do not store Telegram user IDs, usernames, names, photos, or profile data. If a minimal sender/contact comparison is required during webhook validation, perform it in memory and discard it immediately.

### Deduplication

Create a unique index on `phone_e164`. Use an idempotent insert (`INSERT ... ON CONFLICT(phone_e164) DO NOTHING`). Also make webhook processing idempotent by recording each Telegram `update_id` once.

---

## 6. Dashboard requirements

### Pages
1. **Overview** — total opt-ins, confirmed numbers, campaign status.
2. **Campaigns** — create, pause, resume, cancel, and view campaigns.
3. **Verified numbers** — searchable list showing only masked numbers by default.
4. **Exports** — generate and download XLSX, CSV, and TXT.
5. **Settings** — bot token, admin notification setup, retention policy.

### Required behavior
- No arbitrary phone-number range generator.
- No account-probing feature.
- No customer messaging feature.
- Duplicate phone numbers are stored once.
- Show a clear distinction between:
  - `telegram_confirmed`: user shared their own number with the bot.
  - `not_verified`: user has not completed the opt-in flow.
- Never interpret `not_verified` as “does not have Telegram”.
- Export only `telegram_confirmed` numbers.
- Allow the admin to delete a campaign and its associated records.
- Protect exports with admin authentication and short-lived download links.

---

## 7. Export formats

### TXT
One E.164 phone number per line, for example:

```text
+98912XXXXXXXX
+98935XXXXXXXX
```

### CSV
A single column named `phone_e164`.

### XLSX
A single worksheet named `Verified Numbers`, with one column: `Phone Number`.

Do not include names, Telegram IDs, usernames, profile data, or any extra customer fields.

For a large export, generate the file asynchronously and save it temporarily in R2. Provide a short-lived authenticated download link. Set an automatic deletion/retention period for export files.

---

## 8. Capacity and time estimates

The system can be designed to handle 100,000 or more **opted-in records** as a data-processing and export workload, subject to the Cloudflare plan limits, queue throughput, D1 query design, and export size.

This does **not** mean it can discover Telegram accounts for 100,000 arbitrary phone numbers. This design does not perform phone-number enumeration.

Before starting a campaign, estimate completion time from:
- Number of people who still need to complete the opt-in flow.
- Observed rate of incoming contact shares.
- Queue backlog and export-generation time.

Because customers themselves initiate contact sharing, there is no reliable fixed completion time for the opt-in collection phase. Show an estimate only for queued records and file generation, not for how long people will take to respond.

---

## 9. Security and privacy checklist

- Keep the Telegram bot token in Cloudflare Worker secrets; never put it in frontend code or GitHub.
- Use admin authentication (Cloudflare Access or a secure application login).
- Validate Telegram webhook requests and deduplicate update IDs.
- Use HTTPS only.
- Restrict D1 and R2 access to the Worker.
- Mask phone numbers in the dashboard by default.
- Set a clear retention period and delete expired data.
- Provide a deletion process for customers who withdraw consent.
- Record consent timestamp and purpose.
- Do not use customer contact data for a different purpose without a valid legal basis.
- If operating in the EU/EEA, review GDPR requirements and local electronic-marketing rules with a qualified professional.

References:
- Telegram Privacy Policy: https://telegram.org/privacy
- GDPR overview: https://commission.europa.eu/law/law-topic/data-protection/data-protection-eu_en
- Telegram Spam FAQ: https://telegram.org/faq_spam

---

## 10. Google AI Studio implementation workflow

1. Open Google AI Studio: https://aistudio.google.com/
2. Select **Build** and create a React + TypeScript web application.
3. Paste the implementation prompt below.
4. Ask AI Studio to generate the frontend, Worker API, D1 schema/migrations, Queue producer/consumer, Telegram webhook, and tests as separate files.
5. Connect the project to GitHub using AI Studio's GitHub integration.
6. Deploy the backend to Cloudflare Workers and configure D1, Queues, R2, secrets, and webhook URL.
7. Test with a small set of real volunteers before enabling a larger campaign.

Google AI Studio Build documentation:
https://ai.google.dev/gemini-api/docs/aistudio-build-mode

GitHub:
https://github.com/

Cloudflare Workers GitHub integration/deployment:
https://developers.cloudflare.com/workers/ci-cd/

---

## 11. Prompt for Google AI Studio

Build a production-quality, responsive web application named **Telegram Opt-in Number Manager**.

### Technology
- React + TypeScript frontend.
- Cloudflare Workers backend using TypeScript.
- Cloudflare D1 database.
- Cloudflare Queues for durable asynchronous jobs.
- Cloudflare R2 for temporary export files.
- Telegram Bot API webhook for user-initiated contact sharing.
- Use Cloudflare-compatible libraries only. Do not assume a full Node.js server, local filesystem, or persistent process exists.
- Keep secrets server-side.

### Product behavior
- This is a consent-based customer verification application.
- Do not implement arbitrary phone-number generation, sequential range scanning, MTProto, Telethon, `contacts.resolvePhone`, `contacts.importContacts`, account enumeration, proxy rotation, or parallel probing of unknown phone numbers.
- Do not implement private messaging, bulk messaging, marketing messages, invitations, or customer outreach.
- A customer must voluntarily start the Telegram bot and share their own contact using Telegram's request-contact button.
- Validate that the shared contact belongs to the sender before storing it.
- Store only the normalized E.164 phone number plus the minimum consent and campaign metadata. Do not persist Telegram user ID, username, display name, photo, or profile details.
- Deduplicate numbers with a unique database constraint and idempotent inserts.
- A customer who has not shared their contact must be shown as `not_verified`, never as `no_telegram_account`.
- Notify the configured administrator through Telegram once a campaign is complete.
- The admin must first start the bot so the bot can notify the admin chat.
- Provide XLSX, CSV, and TXT exports containing only confirmed phone numbers.
- TXT must contain one E.164 number per line.
- XLSX must contain one worksheet and one column only.
- Generate large exports asynchronously and store them temporarily in R2 with expiring download links.
- Support at least 100,000 opted-in database records as a scalable storage/export target, while respecting Cloudflare quotas and limits.
- Show estimated processing time only for queued work and export generation; do not invent a completion time for customer opt-in responses.

### Dashboard
Create a clean, professional RTL Persian interface with:
- Overview cards.
- Campaign management.
- Verified-number list with masked numbers by default.
- Search and filters.
- Campaign status and progress.
- Export center.
- Bot configuration instructions.
- Admin notification configuration.
- Data retention and deletion controls.

### Engineering requirements
- Generate a complete file structure.
- Include D1 SQL migrations and indexes.
- Include Worker routes and Telegram webhook handler.
- Verify webhook authenticity as supported by Telegram's Bot API deployment options; also use a secret webhook path and strict input validation.
- Make webhook processing idempotent using Telegram update IDs.
- Use Queue messages for durable asynchronous export generation and campaign bookkeeping.
- Add structured logs without logging full phone numbers or bot tokens.
- Add unit tests for phone normalization, own-contact validation, deduplication, webhook idempotency, authorization, and export formatting.
- Add `.dev.vars.example` with placeholders only; never commit secrets.
- Add `wrangler.jsonc` or `wrangler.toml`, migrations, deployment instructions, and a README.
- Explain every Cloudflare dashboard setup step.
- Do not claim that a feature works until it has been tested in the Cloudflare Workers runtime.
- Keep frontend and backend code separated and use strict TypeScript types.

First produce the architecture and file tree. Then implement the project incrementally, running tests after each major stage.
