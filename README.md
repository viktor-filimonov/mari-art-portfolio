# Mari Art — Portfolio

Editorial one-page portfolio for **Mari Art**, fashion stylist based in Dubai. Static HTML / Tailwind / vanilla JS — no build step.

**Live:** https://masyaart.vercel.app

## Sections

- **Hero** — full-bleed editorial cover, fades softly into the next section.
- **About** — heading, stats grid, booking pill, signature, with a companion street photo on the right column.
- **Selected Work** — asymmetric grid of 12 projects, each opens into a detail overlay or a single-image lightbox.
- **Manifesto** — oxblood block, large quote.
- **Services** — three-column outline (editorial · commercial · personal).
- **Contact** — `Let's talk.` email link, social links, and an editorial lead form.

## Lead form

Submissions POST as `application/x-www-form-urlencoded` to a Google Apps Script endpoint, which appends a row to a private *Mari Art — Leads* sheet. On success the form is replaced by an editorial Thank-You state (display headline + mono receipt + signature). The webhook URL is hardcoded in `index.html`.

Schema written to the sheet:

| Timestamp | Name | Channel | Handle | Project | Timing | Message | Source | UserAgent |
|---|---|---|---|---|---|---|---|---|

## Stack

- **Tailwind** via Play CDN (no build), with a custom palette — paper / ink / clay / oxblood / mute.
- **Type** — Cormorant Garamond (display), Inter Tight (body), JetBrains Mono (labels).
- **Deploy** — Vercel (`vercel --prod` from project root).
- **Form storage** — Google Sheets via Apps Script web app webhook.

## Local dev

```sh
python3 -m http.server 8765
# open http://localhost:8765
```

## Deploy

```sh
vercel --prod
```

## Tags

- `v1` — initial public release.
