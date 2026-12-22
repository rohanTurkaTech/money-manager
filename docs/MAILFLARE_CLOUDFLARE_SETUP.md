# Mailflare & Cloudflare DNS Setup for `turka.tech` (TT-83)

## 1. Why Mailflare Instead of Gmail TCP SMTP?
Cloudflare Workers do not allow outbound raw TCP connections (ports 465/587) required by standard `nodemailer` SMTP. `lib/email.ts` now sends transactional emails (account verification, workspace member invites, and password reset OTPs) via **Mailflare's HTTPS API** using `fetch()`, with automatic Gmail SMTP fallback in local development when Mailflare keys are absent.

## 2. Cloudflare DNS Records for `turka.tech`
In **Cloudflare Dashboard → `turka.tech` → DNS → Records**, configure the records provided by Mailflare (set Proxy status to **DNS Only / Grey Cloud** for all email records):

| Type | Name | Content / Value | TTL | Proxy |
| :--- | :--- | :--- | :--- | :--- |
| `TXT` (SPF) | `@` (or `turka.tech`) | `v=spf1 include:_spf.mailflare.io ~all` *(replace with exact Mailflare SPF string)* | Auto | DNS Only |
| `TXT` / `CNAME` (DKIM) | `mailflare._domainkey` *(or selector from Mailflare)* | `<DKIM public key / CNAME target from Mailflare dashboard>` | Auto | DNS Only |
| `TXT` (DMARC) | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@turka.tech; pct=100` | Auto | DNS Only |
| `MX` *(Optional Inbound)* | `@` | `<Mailflare MX target if inbound routing is enabled>` | Auto | DNS Only |

## 3. Environment Variables & Cloudflare Secrets
Add these variables to `.env` locally and via `wrangler secret put` in Cloudflare Workers:

```env
MAILFLARE_API_URL=https://mailflare.io
MAILFLARE_API_KEY=mf_live_your_api_key_here
MAILFLARE_FROM_EMAIL=noreply@turka.tech
MAILFLARE_FROM_NAME=Money Manager
```

To push secrets to Cloudflare Workers:
```bash
bunx wrangler secret put MAILFLARE_API_URL
bunx wrangler secret put MAILFLARE_API_KEY
bunx wrangler secret put MAILFLARE_FROM_EMAIL
```

---

## Final Production Decision (`workers.dev` Temp Domain)
- **Active Deployment URL:** `https://workers.dev`
- **DNS Decision:** Per team lead confirmation, `turka.tech` authoritative nameservers remain at the existing registrar (no zone transfer required).
- **Email Transport:** Application routes transactional emails via configured HTTPS Mailflare relay (`MAILFLARE_API_URL` / `MAILFLARE_API_KEY`) when provisioned, with automatic fallback transport configured via environment secrets.
