# QA audit progress log — https://mirrae.org (LIVE PRODUCTION), 2026-12-13
Browser: Claude in Chrome (user's Chrome profile).
- Home loads: TTFB 243ms, load 417ms, no console errors, no broken images, no horizontal overflow. No og:image.
- BUG: clicking "Sign in" (header) -> "Application error: a client-side exception" full-page crash. EV-002.
- BUG (content): FAQ "Does it work with Shopify?" says Shopify app is "next on our roadmap" but app is live on App Store.
- Contact form validation tested (not submitted). Blog empty. Terms = Draft v0.1. Unknown routes -> raw JSON. /#features missing.
- Root cause BUG-001: cloudbuild passes only NEXT_PUBLIC_APP_URL; bundle has clientId:"".
- Phone 390px (iframe emulation): no overflow; menu OK.
- Widget mock flow: consent, bad file, no person, capped, noback, result, Escape - OK.
- Live API negatives: all 401/400/404 as expected; Stripe unsigned -> 500.
- Headers: no HSTS/CSP/XFO/nosniff/Referrer-Policy. http->https 302. widget.js max-age=0.
- App Store listing: "not currently available" (Limited visibility).
- Shopify embedded admin (mirrae-dev, read-only): loads, usage maths consistent, theme deep link OK, credits "22.0".
- Theme preview: floating button on store home page opens upload dialog (no product).
- BLOCKED: all /app and /app/admin (no sign-in), real try-on, purchases, contact submit, pause/resume.
- Deliverables: Mirrae-QA-Audit-2026-12-13.xlsx, Mirrae-QA-Signoff-2026-12-13.pdf, evidence/ (24 files).
## To resume after BUG-001 is fixed
Re-run the BLOCKED rows (FUNC-035..048, ROLE-005..008, E2E-001/004-010, UI-012, NEG-011..013, SEC-012/013, PERF-008/009) with a test merchant + test admin account.
