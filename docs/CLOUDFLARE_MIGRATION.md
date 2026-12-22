# AWS EC2 + MongoDB → Cloudflare Workers, D1 & R2 Migration Plan (TT-82)

## 1. Architecture Mapping

| Component | Legacy AWS Stack | Target Cloudflare Stack |
| :--- | :--- | :--- |
| Compute / Runtime | AWS EC2 + Docker (`13.239.58.118:3000`) | Cloudflare Workers via `@opennextjs/cloudflare` (`wrangler.jsonc`) |
| Primary Database | MongoDB + Mongoose | Cloudflare D1 Relational SQLite (`migrations/0001_init.sql`, `lib/d1.ts`) |
| Object / Backup Storage | Local / S3 JSON Backups | Cloudflare R2 Bucket (`STORAGE_BUCKET`, `lib/r2.ts`, `/api/backups`) |
| Transactional Email | Gmail TCP SMTP (`nodemailer`) | Mailflare HTTPS API (`lib/email.ts`, `noreply@turka.tech`) |
| Auth & Device Security | Custom JWT | Clerk (`@clerk/nextjs`) + RBAC Sync + FingerprintJS (`visitorId`) |

## 2. Step-by-Step Safe Cutover Plan
1. **Provision Cloudflare D1 & R2**:
   ```bash
   bunx wrangler d1 create money-manager-db
   # Paste the returned database_id into wrangler.jsonc
   bunx wrangler r2 bucket create money-manager-assets
   ```
2. **Apply Relational Schema & Export Existing MongoDB Data**:
   ```bash
   bunx wrangler d1 migrations apply money-manager-db --remote
   bun run scripts/export-mongo-to-d1.ts
   bunx wrangler d1 execute money-manager-db --remote --file=migrations/0002_seed_from_mongo.sql
   ```
3. **Configure Worker Secrets**:
   ```bash
   bunx wrangler secret put JWT_SECRET
   bunx wrangler secret put OPENAI_API_KEY
   bunx wrangler secret put CLERK_SECRET_KEY
   bunx wrangler secret put MAILFLARE_API_URL
   bunx wrangler secret put MAILFLARE_API_KEY
   ```
4. **Build & Verify on Workers Preview (`*.workers.dev`)**:
   ```bash
   bun run cf:deploy
   ```
   Verify login/Clerk SSO, FingerprintJS audit logs, Hey MM voice assistant, and R2 backups on the `.workers.dev` preview URL before changing DNS.
5. **DNS Cutover (`turka.tech`)**:
   - Keep AWS EC2 container running in warm standby for 48 hours.
   - Point custom domain / subdomain in Cloudflare Workers → Triggers → Custom Domains (`app.turka.tech` or `turka.tech`).

## 3. Instant Rollback Plan (< 2 Minutes)
- **Step 1**: In Cloudflare Dashboard → DNS / Workers Custom Domains, detach the custom domain from the Worker and restore the `A` record pointing back to AWS EC2 (`13.239.58.118`).
- **Step 2**: Because `lib/auth.ts`, `lib/email.ts`, and `lib/d1.ts` retain backward-compatible fallbacks (`MONGODB_URI`, JWT cookie, Gmail SMTP), the AWS EC2 Docker instance continues serving traffic immediately with zero code changes.
