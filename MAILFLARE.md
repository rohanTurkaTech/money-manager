# Mailflare (Cloudflare Email Service) Setup & Architecture

## 1. Overview
The **Money Manager** application uses **Cloudflare Email Service (Mailflare)** via native Cloudflare Worker Bindings (`EMAIL`) to send transactional emails directly from the edge without external SMTP servers or third-party API keys.

## 2. How It Works (Architecture Flow)
1. **Domain & DNS:** The domain (`verify-staff.info`) is verified on Cloudflare with automated **SPF**, **DKIM**, and **DMARC** DNS records to ensure email deliverability.
2. **Worker Binding (`EMAIL`):** The Cloudflare Worker (`money-manager`) is bound to Cloudflare Email Service via the `EMAIL` binding configured in the Wrangler configuration.
3. **Application Dispatch:** When an email trigger occurs in the Next.js backend, the Worker invokes `env.EMAIL.send()` to dispatch the message directly through Cloudflare's edge network.

## 3. Configuration Requirements
* **Cloudflare Worker Binding:**
  * Binding Type: `Email Service`
  * Variable Name: `EMAIL`
* **Sender Requirement:** All outbound emails must use a `from` address belonging to the verified domain (`@verify-staff.info`).
* **Deployment:** Deployed to `money-manager.verify-staff.info` via `bun run cf:deploy`.

## 4. Verification & Troubleshooting
* **Testing in Production:** Local development (`wrangler dev`) simulates email sending in the console; actual email delivery must be tested on the deployed environment (`money-manager.verify-staff.info`).
* **Checking Delivery & Errors:**
  * Go to **Cloudflare Dashboard → Workers & Pages → money-manager → Observability (Workers Logs)** to inspect runtime exceptions.
  * Check **Email Service** in the Cloudflare sidebar for bounce or delivery logs.
* **Common Issues:**
  * *Unverified Sender:* Ensure the `from` address matches `@verify-staff.info`.
  * *Sandbox Restrictions:* If the Cloudflare account is in sandbox/testing mode, recipient email addresses must be verified in the Cloudflare dashboard first.
