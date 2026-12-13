# Mirrae Growth: lead research, outreach and reply tracking inside the platform

Drafted 2026-12-09. A plan to discuss, not built. The merchant-facing roadmap (plans, free tier, email capture, revenue attribution, cheaper engine) stays in `docs/product-plan.md`; this file covers how Mirrae finds and wins merchants.

## 1. What we are building

One admin-only area, `/app/admin/growth`, that runs the whole path from "a store we found" to "a paying shop":

```
Find -> Research -> Score -> Make a demo -> Write email -> Approve -> Send
  -> Reply arrives -> Classify -> Follow up or stop -> Install -> Paying
```

Every number the user asked for comes from that one table chain: how many leads, how many researched, emailed, opened the demo, replied (and what they said), installed, and paid.

Principles:

1. **A human approves every email.** The system drafts; Vikram presses Send. No bulk blast. This keeps us legal, keeps quality high, and protects the domain.
2. **Do-not-contact always wins.** One suppression list (email and domain), checked at send time, not only at import.
3. **Research politely.** Low request rate, respect `robots.txt` and 429 answers (we were rate-limited by every store we hit on 2026-12-07), cache results, never retry around a block.
4. **Close the loop.** A lead links to its `Shop` when that store installs, so outreach is measured by installs and revenue, not by opens.

## 2. How the tools that do this work (research, 2026-12-09)

| Tool type | What they do | What we take |
|---|---|---|
| Lead databases (Store Leads, Apify Shopify actors) | Lists of Shopify stores filterable by country, category, apps, size; about $1.40 to $4.50 per 1,000 stores on Apify | Buy or import a filtered list instead of crawling stores ourselves |
| Clay | "Waterfall": try data sources one after another until a field is found; AI agent researches each company; formula lead score | Our research step: our own signals plus Gemini, scored by a simple formula |
| Instantly / Smartlead / lemlist | Many sending mailboxes, warm-up, one shared inbox for replies, AI reply classification, webhooks on reply/bounce/unsubscribe | Shared reply inbox + classification + stop-on-reply, built small |
| Genlook (main competitor) | Free tier, email capture, analytics, Klaviyo, size assistant, many categories | Already in `docs/product-plan.md` |

Constraints found:

- Transactional providers **forbid cold email**: Resend's acceptable-use policy bans cold outreach and scraped lists. Our app email (when SES or similar is set up) must stay separate from outreach.
- Hostinger Business mail allows about 1,000 messages per day per mailbox (Business Starter); enough for us, since we should send 20 to 40 a day at the start.
- Deliverability guidance (mostly from vendors): use a **separate sending domain** for outreach, warm it up 2 to 6 weeks, keep bounces under 2% and spam complaints under 0.3%, SPF + DKIM + DMARC, one-click unsubscribe.
- UK (PECR): companies and LLPs may be emailed for business without prior consent; sole traders may not. US (CAN-SPAM): a commercial email needs a physical postal address and an opt-out. India/UAE: check before writing.
- Founders of other Shopify apps report that the first installs come from hand-held outreach and onboarding, and that reviews then drive App Store ranking. Paid installs or reviews break Shopify's rules.

## 3. Data model (new Prisma models)

| Model | Holds | Notes |
|---|---|---|
| `Lead` | store domain (unique), name, platform, country, category, company number, source, `stage`, fit score, owner notes, `shopId` (set on install) | Stage: NEW, RESEARCHED, QUALIFIED, DEMO_READY, CONTACTED, REPLIED, INTERESTED, INSTALLED, PAYING, LOST, DO_NOT_CONTACT |
| `LeadContact` | email, where it was found (URL), kind (generic business / personal), verified at, bounced at | Prefer generic business addresses |
| `LeadResearch` | snapshot: products seen, garment types, theme, apps detected, Gemini summary, score breakdown, source URLs, fetched at | Re-run at most once a week |
| `LeadDemo` | product image used, stock person used, result image key (S3), approved at, public token | Shown on a preview page, see section 5 |
| `OutreachMessage` | lead, contact, direction (OUT/IN), subject, body, status (DRAFT, APPROVED, SENT, BOUNCED, RECEIVED), Message-ID, In-Reply-To, sent at, sequence step | Threads by Message-ID, not by subject |
| `ReplyLabel` | message, label (INTERESTED, QUESTION, NOT_NOW, NOT_INTERESTED, UNSUBSCRIBE, OUT_OF_OFFICE, BOUNCE), confidence, set by (AI or human) | Human can correct; corrections are kept |
| `Suppression` | email or domain, reason, created at | Checked at every send |
| `LeadEvent` | lead, type, data, at | Timeline: researched, demo viewed, replied, installed |

All admin-only, audited like `AdminAuditLog`. No shopper data involved.

## 4. Services and jobs (fits the repo layout)

| Piece | Where | What it does |
|---|---|---|
| Lead import | `services/internal/growth/leads.ts`, route `POST /api/admin/growth/leads` | Add by URL, or CSV import (from a bought list); normalises the domain, dedupes, skips suppressed domains |
| Researcher | `services/internal/growth/research.ts` + `services/external/store-scan.ts` | Polite fetch of homepage and contact page (one store at a time, a few seconds apart, stop on 429), Shopify detection, business emails, garment categories; Gemini writes a 3-line summary and fit notes; UK: Companies House API for company status |
| Scorer | `lib/growth/score.ts` (pure, unit-tested) | Points: sells clothing, on Shopify, registered company, generic email found, catalogue has front-facing photos, country we can legally email; minus points: not clothing, sole trader, no email |
| Demo maker | `services/internal/growth/demo.ts` | Runs the existing try-on pipeline on one product photo and a stock person; saved for human approval |
| Composer | `services/internal/growth/compose.ts` | Gemini drafts from the research and the template; nothing is sent from here |
| Sender | `services/external/outreach-mail.ts` | SMTP from the outreach mailbox; daily cap, sending hours, spacing, `List-Unsubscribe` header, suppression check right before sending |
| Reply reader | `services/external/outreach-inbox.ts` | IMAP read of the same mailbox every few minutes; matches replies by In-Reply-To; flags bounces |
| Classifier | `services/internal/growth/classify.ts` | Gemini labels each reply; UNSUBSCRIBE and NOT_INTERESTED add to suppression and stop the sequence automatically |
| Scheduler | Cloud Scheduler calling a secret-protected `POST /api/internal/growth/tick` | Same pattern as `mirrae-purge`; no in-process timers |

## 5. Demo preview page (the hook)

Instead of an attachment, each email links to `https://mirrae.org/p/<token>`: their product on a model, before/after, "AI preview, not a size guarantee", an Install button (after approval) and "not interested" (adds to suppression). Opening the page is a real interest signal, so we do not need tracking pixels (which hurt deliverability and privacy). Tokens are random, expire after 30 days, and the page is `noindex`.

## 6. Screens

1. **Pipeline**: board by stage, filters (country, score, category), bulk "research" and "make demo".
2. **Lead page**: research summary, contacts, demo, email thread, timeline, notes, "do not contact".
3. **Approve queue**: drafted emails with the demo, Edit / Approve / Skip. Today's sending budget shown.
4. **Inbox**: replies with their label; "Interested" and "Question" at the top.
5. **Dashboard**: funnel (leads, researched, emailed, demo opened, replied, interested, installed, paying), reply rate by template and country, bounce and unsubscribe rates (with red lines at 2% and 0.3%), revenue from outreach leads.

## 7. Phases

| Phase | Scope | Size (estimate) |
|---|---|---|
| G0 | Models + migration, add/import leads, pipeline board, lead page, notes, suppression | about 1 week |
| G1 | Researcher + scorer + Companies House | about 1 week |
| G2 | Composer, approve queue, SMTP sender, IMAP reply reader, classifier, follow-up (one, after 6 days) | about 1.5 weeks |
| G3 | Demo maker + preview page | about 1 week |
| G4 | Dashboard, lead-to-shop link on install, revenue from outreach | about 1 week |

Everything is admin-only and does not change the Shopify app the reviewer is testing. Deploy each phase with care while review is open.

## 7a. G1 in detail: researcher, scorer, Companies House (designed 2026-12-13)

**What a "Research" press does for one lead** (button on the lead page, plus "Research next 20 NEW leads" on the pipeline; runs in the background with `after()`, one store at a time, about 5 s between requests, never two at once on the one Cloud Run instance):

| Step | Requests | Kept |
|---|---|---|
| `robots.txt` | 1 | Paths it disallows for us are skipped |
| Homepage | 1 | Shopify detection (`cdn.shopify.com`, `Shopify.theme`), title, `mailto:` links and addresses in the page, link to a contact page |
| Contact page (only if linked from the homepage) | 0-1 | Addresses |
| Shopify catalogue `/products.json?limit=50` (only if Shopify) | 0-1 | Product types and titles (garment categories), share of products with photos |
| Companies House (UK leads with a company number or a name) | 1-2 | Company status (active / dissolved), type (ltd, llp), registered name |
| Gemini (`VERTEX_CHECK_MODEL`, text only) | 1 | Three-line summary and fit notes from the facts above (no images) |

At most 4 requests to a store per research, user agent `MirraeResearch/1.0 (+https://mirrae.org/contact)`. A 429, 403 or timeout stops that store at once and is stored as `BLOCKED` (never retried around); a lead is not researched again within 7 days.

**Safety:** the fetcher reuses the private-address check from `lib/security/product-image.ts` (moved to a shared `lib/security/public-fetch.ts`): https only, the host must resolve to public addresses only, no redirects to another host, 1 MB and 10 s per response, HTML/JSON only. Pages are parsed as text (no script ever runs). Found addresses are kept only if they are on the store's own domain or a common mail provider, and the page they came from is recorded.

**New data:** `LeadResearch` (one row per research: status OK / BLOCKED / FAILED, facts as JSON, summary, score breakdown, source URLs, time) and on `Lead`: `score`, `researchedAt`, `companyStatus`. Found addresses become `LeadContact` rows (suppressed ones skipped); a good research moves NEW to RESEARCHED.

**Score (`lib/growth/score.ts`, pure, 0-100):** sells clothing +30, on Shopify +20, business address found +15, UK company active (ltd/llp) +15, products have photos +10, country we can email (GB first) +10; no address -20, dissolved company or sole trader -40, not clothing -50. 60 or more = QUALIFIED is suggested (the admin still moves it).

**Not in G1:** sending email, demos, crawling beyond those pages, buying lists.

## 7b. G2 in detail: write, approve, send, read replies (designed 2026-12-13)

Split in two so sending can be watched on its own before replies are automated:

**G2a: draft, approve, send**

- **Who can be emailed:** a lead in QUALIFIED or DEMO_READY, country on the allowed list (GB first), with a BUSINESS address that is not suppressed and has not bounced. UK: the company must be found active on Companies House (PECR lets us email companies and LLPs, never sole traders); without that check the draft is refused.
- **Composer:** Gemini drafts subject and body (UK English, under 120 words, plain text) from the research facts and a fixed outline (who we are, what we saw on their store, one sentence of value, one question). Rules in the prompt: no claim that is not in the facts, no sales numbers, no fake familiarity. A fixed footer that the AI never writes: sender name, `mirrae.org`, the business address if set, and "Not interested? Reply 'stop' and we will not write again." Every draft can be edited before approval.
- **Approve queue** `/app/admin/growth/outbox`: drafts with the lead's research beside them; Edit, Approve, Skip. Shows today's sending budget.
- **Sender:** Cloud Scheduler calls a secret-protected `POST /api/internal/growth/tick` every 5 minutes (same pattern as `mirrae-purge`). It sends at most one approved message per tick, only Monday to Friday 09:00-17:00 UK time, under a daily cap; it claims the message atomically (APPROVED -> SENDING), checks suppression and do-not-contact again right before sending, sends over SMTP (`nodemailer`) with `List-Unsubscribe`, and stores the Message-ID. The lead moves to CONTACTED.
- **Brakes:** a manual pause switch, and an automatic pause when 3 or more bounces arrive in a day or bounces pass 2% of the last 50 sends.
- **New data:** `OutreachMessage` (lead, contact, direction OUT/IN, step 1 or 2, subject, body, status DRAFT/APPROVED/SENDING/SENT/FAILED/SKIPPED/RECEIVED/BOUNCED, Message-ID, In-Reply-To, times, who approved), `LeadContact.bouncedAt`, and a one-row `OutreachSettings` (paused, daily cap, footer address, IMAP cursor).

**G2b: replies, labels, follow-up**

- **Reply reader** (same tick): reads new mail over IMAP (`imapflow`) from a saved UID cursor, so the mailbox itself is left alone for a human; matches a reply to our message by In-Reply-To/References (never by subject); a bounce notice marks the address bounced and the message BOUNCED.
- **Classifier:** Gemini labels each reply INTERESTED / QUESTION / NOT_NOW / NOT_INTERESTED / UNSUBSCRIBE / OUT_OF_OFFICE; UNSUBSCRIBE and NOT_INTERESTED put the lead on do-not-contact at once; INTERESTED moves the lead to INTERESTED; the admin can correct any label.
- **Follow-up:** 6 days after the first email, with no reply and no bounce, one follow-up is drafted into the approve queue (never sent without approval). Nothing after that.
- **Inbox page:** replies with their labels, Interested and Question first.

**Mailbox:** its SMTP/IMAP host, user and password live only in Secret Manager (`OUTREACH_SMTP_*`, `OUTREACH_IMAP_*`); the owner types the password there, never in chat or code.

## 8. Decisions needed

1. **Sending mailbox.** Recommended: a second domain (for example `trymirrae.com`) with one mailbox, warmed for 2 to 3 weeks; keeps `mirrae.org` safe. Alternative: `connect@mirrae.org` at very low volume (risks the main domain).
2. **Lead source.** Recommended: buy one filtered list (UK clothing on Shopify, a few hundred stores) from a lead database, then research with our tool. Alternative: add stores by hand.
3. **Countries.** UK first (rules are clear: registered companies only). US needs a postal address in every email. India/UAE later.
4. **Who writes.** AI drafts, Vikram approves every send (recommended), or fully manual.

## Sources

- Apify Shopify store lead actors: https://apify.com/ecommerce_leads/store-leads-14m-e-commerce-leads , https://apify.com/bulkleads/shopify-store-leads
- Clay waterfall and Store Leads: https://clay.com/waterfall-enrichment , https://www.clay.com/tools/generate-ecommerce-leads
- Outreach tools comparison (vendor-written): https://www.g2.com/compare/instantly-vs-smartlead-vs-lemlist , https://www.smartlead.ai/blog/instantly-alternatives
- Deliverability (vendor-written): https://instantly.ai/blog/how-to-achieve-90-cold-email-deliverability-in-2025/ , https://www.clay.com/blog/b2b-cold-email-deliverability
- Resend acceptable use: https://resend.com/legal/acceptable-use
- Hostinger mail limits: https://www.hostinger.com/support/4625828-parameters-and-limits-of-hostinger-email/
- ICO business-to-business marketing: https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/business-to-business-marketing/
- First installs (Shopify community and partner blog): https://community.shopify.dev/t/got-approved-3-weeks-ago-what-actually-worked-for-your-first-50-installs/37237 , https://www.shopify.com/partners/blog/app-installs
