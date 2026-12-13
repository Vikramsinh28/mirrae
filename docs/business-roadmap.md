# Mirrae business roadmap

Saved 2026-12-13 as a reference for future planning. It is a proposal, not a set of decisions:
nothing here is validated by merchant data yet. The engineering-side plan is `docs/product-plan.md`;
outreach tooling is `docs/growth-platform-plan.md`.

## 1. Revenue channels

1. **Shopify App Store** (main, self-service): free install, 5 free credits, paid credit packs, reviews, international reach.
2. **Direct B2B sales**: clothing brands; personal demos, free onboarding, custom credit packages, account support, monthly/annual agreements.
3. **Enterprise**: large retailers; high-volume credit agreements, custom limits, dedicated support, custom integrations where supported, reporting, negotiated pricing.
4. **Agency and reseller partners**: Shopify agencies; referral commissions, demo accounts, onboarding help, sales materials, volume agreements.

## 2. Customer packages

Keep the public credit packs. Add B2B packages only after costs and margins are validated.

| Package | Target | Offer |
|---|---|---|
| Starter | Small stores | Free credits + self-service |
| Growth | Growing brands | Credit packs + onboarding |
| Business | Established brands | Volume pricing + support |
| Enterprise | Large retailers | Negotiated agreement |
| Agency Partner | Shopify agencies | Referral/reseller program |

Never promise unlimited usage: agree credit volume, processing cost, support and service terms.

## 3. Sales and marketing channels

LinkedIn (founders, fashion CEOs, e-commerce managers, agency owners), Instagram (try-on demos, short videos),
Google SEO + Ads ("Shopify virtual try-on", "AI fitting room", "virtual clothing try-on"),
YouTube (demos, install tutorials, case studies), cold email (qualified Shopify clothing stores, personalised demos).

## 4. Website (mirrae.org)

Pages: Home, How It Works, Features, Pricing, Demo (interactive), For Brands, Enterprise, Partners,
Integrations, Privacy & Security, Documentation, Contact. The home page should have a working demo, not only screenshots.

## 5. Sales kit

Company profile PDF, product presentation PDF, 60-second demo video, Shopify install video, before/after demos,
merchant onboarding guide, enterprise proposal template, agency partnership proposal, cold email templates,
LinkedIn outreach templates, social post templates, FAQ / objection-handling doc.

## 6. Product roadmap

- **Stage 1, immediate (commercially ready):** install/uninstall flows, credit purchases + billing webhooks, failed try-on never charged, photo deletion, daily caps + low-credit warnings, Dawn / Horizon / Debut Vintage, mobile, support and troubleshooting docs.
- **Stage 2, growth (merchant experience):** onboarding wizard, demo mode, credit purchase history, usage + billing dashboard, email notifications, product-level analytics, feedback collection, referral tracking.
- **Stage 3, expansion (B2B / enterprise):** enterprise account management, agency partner dashboard, bulk credit purchasing, custom packages, API access if the architecture supports it, custom integrations, partner attribution + commissions.
- **Stage 4, long term:** more e-commerce platforms, more clothing categories, better garment visualisation, more languages, advanced analytics, other virtual shopping experiences.

Keep claims honest: try-on is an AI approximation, not a size or fit guarantee; test any new category or integration before marketing it.

## 7. International order (to test, not validated)

1. United States, 2. United Kingdom, 3. UAE (Arabic shopper support), 4. Canada, 5. Australia.
Suggested start: US and UAE, then expand on real acquisition and usage data.

## 8. Business and legal setup

Legal entity + business bank account, payment and tax arrangements, Shopify Billing compliance, Terms + Privacy Policy,
GDPR and other privacy law, data retention/deletion documentation, AI image-processing disclosures,
processor/vendor agreements, support and refund policy, trademark check for "Mirrae".
Check that uploads, generated images, backups, logs and AI providers all match the advertised retention promise.

## 9. Metrics dashboard

Website visitors, app installs, activated stores, first successful try-ons, credits consumed, paid stores,
revenue per store, repeat purchases, failed try-on rate, cost per try-on, customer acquisition cost, agency referrals.

Funnel: website visitors -> app installs -> first successful try-on -> first paid credit purchase -> repeat purchases / retained merchants.

## 10. First 90 days

- **Days 1-15, foundation:** finalise website, demo store, pricing and packages, product testing, sales presentation, onboarding process, legal/privacy docs.
- **Days 16-30, launch:** optimise App Store listing, start LinkedIn and Instagram, publish demo videos, contact first 100 qualified merchants and 20 agencies, offer personal demos.
- **Days 31-60, acquisition:** follow up, convert trial stores to paid, collect feedback, agency partnerships, referral program, improve onboarding, measure real cost per try-on.
- **Days 61-90, scale:** approach larger brands, enterprise proposals, test Google Ads, repeat-purchase campaigns, partner materials, review revenue / retention / margins, pick the next market.

## 11. Profitability

Gross revenue per try-on at current prices (before Shopify's share, AI, infrastructure and support):

| Pack | Front only (1 credit) | Three views (2 credits) |
|---|---|---|
| $9 / 50 | $0.18 | $0.36 |
| $34 / 200 | $0.17 | $0.34 |
| $149 / 1,000 | $0.149 | $0.298 |

## 12. Workstreams

01 Brand identity & positioning, 02 Website & landing page, 03 App Store optimisation, 04 Pricing & revenue,
05 B2B sales & lead generation, 06 Enterprise sales, 07 Agency & reseller program, 08 Social media & marketing,
09 Onboarding & support, 10 Product roadmap, 11 Legal, privacy & compliance, 12 Finance & analytics, 13 International expansion.

## Notes against the current state (2026-12-13)

- **Already done from this list:** App Store approval (2026-12-13, visibility Limited), live billing, install/uninstall/redact, billing webhook, no charge on failed try-ons, photo deletion, daily caps, low-credit warnings, Dawn/Horizon/Debut Vintage checks (no try-on run on the last two), admin panel, cold-email pipeline G0-G2a.
- **Cost per try-on is already measured:** about $0.06 front view, about $0.137 per 3-view job (about $0.069 per credit), from the GCP SKU price list on 2026-11-22.
- **Market order conflict:** the roadmap says start with US + UAE, but the outreach pipeline is UK-only today (PECR rules, Companies House check) and US outreach needs a postal address in the footer first. Decide this before scaling outreach.
- **Watch:** `virtual-try-on-001` is reportedly deprecated 2027-03-15; the GCP billing account is a free trial ending 2027-02-12.
