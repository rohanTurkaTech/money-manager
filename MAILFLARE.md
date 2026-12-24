# Mailflare (Cloudflare Email Service) Setup & Architecture

## 1. Overview
The **Money Manager** application uses **Cloudflare Email Service (Mailflare)** via native Cloudflare Worker Bindings (`env.EMAIL`) to send transactional emails (OTP, password reset, verification) directly from the edge without external SMTP servers.

## 2. How It Works (Architecture Flow)
1. **Domain & DNS:** The domain (`verify-staff.info`) is verified on Cloudflare with automated **SPF**, **DKIM**, and **DMARC** DNS records to ensure email deliverability.
2. **Worker Binding (`env.EMAIL`):** The Cloudflare Worker (`money-manager`) uses the `env.EMAIL` (`Send Email` - unrestricted) binding to dispatch messages directly through Cloudflare's edge network.
3. **Application Dispatch:** Backend API routes (`/api/auth/forgot-password`, `/api/auth/verify-email`, `/api/auth/verify-otp`) send emails using the configured sender identity (`MAILFLARE_FROM_NAME <MAILFLARE_FROM_EMAIL>`).
4. **Deployment Notifications:** The post-deploy script (`scripts/notify-deploy.ts`) uses `MAILFLARE_API_KEY` from `.env` to send deployment status alerts.

## 3. Environment Variables & Bindings
* **Cloudflare Worker Binding:**
  * `env.EMAIL` — Cloudflare Send Email binding (`unrestricted`)
* **Wrangler / Worker Environment Variables:**
  * `MAILFLARE_FROM_EMAIL` — `"noreply@verify-staff.info"` (must match the verified Cloudflare domain)
  * `MAILFLARE_FROM_NAME` — `"Money Manager"`
* **Local / CI Secrets (`.env`):**
  * `CLOUDFLARE_API_TOKEN` — Required to deploy via `bun run cf:deploy`
  * `MAILFLARE_API_KEY` — Optional API key used by `scripts/notify-deploy.ts` for deploy email alerts

## 4. Verification & Troubleshooting
* **Testing in Production:** Local development (`wrangler dev`) simulates email sending in the console; actual email delivery must be verified on the deployed environment (`money-manager.verify-staff.info`).
* **Checking Delivery & Errors:**
  * Go to **Cloudflare Dashboard → Workers & Pages → money-manager → Observability (Workers Logs)** to inspect runtime errors.
  * Check **Email Service** in the Cloudflare sidebar for bounce or delivery logs.
* **Common Issues:**
  * *Unverified Sender:* Ensure `MAILFLARE_FROM_EMAIL` uses the verified `@verify-staff.info` domain.
  * *Missing Deploy Alerts:* If `MAILFLARE_API_KEY` is not set in `.env`, `scripts/notify-deploy.ts` skips email alerts without failing the deployment.
