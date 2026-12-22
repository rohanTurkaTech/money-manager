# FingerprintJS Device Identification Setup (TT-81)

## Overview
Money Manager uses the open-source `@fingerprintjs/fingerprintjs` library (`lib/fingerprint.ts`) to generate a browser `visitorId` during **Registration** and **Login**, and records it in **Audit Logs** (`models/AuditLog.ts`) and **User Security Metadata** (`models/User.ts`).

## Environment Configuration
- **No external API key required**: The open-source agent runs locally in the browser and does not require a `NEXT_PUBLIC_FINGERPRINT_API_KEY` or external network calls.
- Optional future upgrade: If migrating to Fingerprint Pro, add `NEXT_PUBLIC_FPJS_API_KEY` in `.env` and pass `{ apiKey }` into `FingerprintJS.load()`.

## Graceful Error Handling & Fallbacks
- **SSR / Server-Side Rendering**: `getDeviceFingerprint()` checks `typeof window === "undefined"` and returns `"server-render"`.
- **Ad-Blockers / Browser Privacy Shields**: Wrapped in `try/catch`; if browser extensions block canvas/audio fingerprinting, it logs a warning and falls back to `"unavailable"` without blocking login or registration.
- **Session Caching**: The `visitorId` is cached in memory (`cachedVisitorId`) per page session to avoid redundant computation.

## Audit & Fraud Prevention Flows
- **Registration (`/api/auth/register`)**: Stores `registrationVisitorId`, initializes `knownVisitorIds`, and writes an `AUTH` audit log entry.
- **Login (`/api/auth/login`)**: Compares incoming `visitorId` against `knownVisitorIds`, flags `"Returning device"` vs `"New/unrecognized device"` in `AuditLog`, and updates `lastLoginVisitorId`.
