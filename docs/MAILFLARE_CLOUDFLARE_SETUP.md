# Mailflare & Cloudflare Integration Guide (`noreply@turka.tech`)

## 1. Mailflare Capabilities & Cloudflare Workers Requirements
- **Why HTTPS API Instead of SMTP:** Cloudflare Workers block raw outbound TCP sockets (ports `25`, `465`, `587`). Mailflare delivers transactional emails over HTTPS (`fetch()`), making it natively compatible with Cloudflare Workers edge isolates.
- **Unified Sender Identity:** All transactional emails—account verification (`sendVerificationEmail`), workspace member invites (`sendMemberInviteEmail`), and password reset OTPs (`sendOtpEmail`)—are unified in `lib/email.ts` and sent from **`Money Manager <noreply@turka.tech>`**.

---

## 2. Cloudflare DNS & Custom Domain Configuration (`turka.tech`)
In **Cloudflare Dashboard → `turka.tech` → DNS → Records**, add the Mailflare verification records with **Proxy status = DNS Only (Grey Cloud)**:

| Record Type | Host / Name | Value / Target | Proxy |
| :--- | :--- | :--- | :--- |
| `TXT` (SPF) | `@` (`turka.tech`) | `v=spf1 include:_spf.mailflare.io ~all` *(use exact SPF value from Mailflare)* | DNS Only |
| `CNAME` / `TXT` (DKIM) | `mailflare._domainkey` | `<DKIM target/key provided by Mailflare>` | DNS Only |
| `TXT` (DMARC) | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@turka.tech; pct=100` | DNS Only |

### Custom Domain & Google SSO (Clerk)
- Attach your custom domain (e.g., `money-manager.turka.tech`) under **Cloudflare Workers → `money-manager` → Settings → Domains & Routes**.
- Once Clerk Production keys (`pk_live_...` & `sk_live_...`) are configured for the custom domain, **Continue with Google** automatically enables on the live custom domain (`components/ClerkGoogleButton.tsx`).

---

## 3. Environment Variables & Cloudflare Secrets
Add the Mailflare credentials to `.env` (and remove legacy `SMTP_EMAIL` / `SMTP_PASS` so `noreply@turka.tech` is used everywhere):

```env
MAILFLARE_API_URL=https://mailflare.io
MAILFLARE_API_KEY=mf_live_your_api_key_here
MAILFLARE_FROM_EMAIL=noreply@turka.tech
MAILFLARE_FROM_NAME=Money Manager
```

Push the secrets to Cloudflare Workers and remove old personal Gmail secrets:
```bash
export CLOUDFLARE_API_TOKEN=\$(grep '^CLOUDFLARE_API_TOKEN=' .env | cut -d '=' -f2-)
bunx wrangler secret put MAILFLARE_API_URL
bunx wrangler secret put MAILFLARE_API_KEY
bunx wrangler secret delete SMTP_EMAIL --force
bunx wrangler secret delete SMTP_PASS --force
```

---

## 4. End-to-End Verification & Deployment
1. **CLI Smoke Test (`noreply@turka.tech`):**
   ```bash
   bun run scripts/test-mailflare.ts your-email@domain.com
   ```
2. **Application Flows:**
   - **Registration (`/register`):** Creates user in Clerk + MongoDB and sends verification link from `noreply@turka.tech`.
   - **Team Member Invite (`/members`):** Sends invite setup email from `noreply@turka.tech`.
   - **Forgot Password (`/forgot-password`):** Sends 6-digit OTP email from `noreply@turka.tech`.
3. **Deploy & Push:**
   ```bash
   bun run cf:deploy && git add -A && git commit -m "feat: unify outbound emails on Mailflare noreply@turka.tech" && git push origin main
   ```

---

## 5. Troubleshooting
- **`Mailflare API error (401/403)`:** Verify `MAILFLARE_API_KEY` matches your active Mailflare project key and `turka.tech` domain status is **Verified** in Mailflare.
- **Emails landing in Spam:** Confirm SPF (`TXT @`), DKIM (`mailflare._domainkey`), and DMARC (`_dmarc`) records are set to **DNS Only (Grey Cloud)** in Cloudflare DNS.
- **Google SSO button hidden:** Ensure the custom domain is bound to Clerk Production keys (`pk_live_...`), as Clerk dev keys (`pk_test_...`) only permit `localhost`.
