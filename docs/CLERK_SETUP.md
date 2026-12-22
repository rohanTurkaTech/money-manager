# Clerk Authentication & RBAC Workspace Bridge (TT-80)

## Required Environment Variables
Add these keys to `.env` (locally) and Cloudflare/EC2 secrets in production:
```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL=/
NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL=/
```

## How RBAC & Workspace Isolation Work with Clerk
1. **Middleware (`proxy.ts`)**: Uses `clerkMiddleware` when Clerk keys are present while preserving backward-compatible JWT cookie fallback when keys are absent.
2. **Session Bridge (`lib/auth.ts`)**: `getAuthSession()` resolves the authenticated Clerk user (`auth()` + `currentUser()`), matches or creates their MongoDB `User` record via `clerkId` or `email`, and preserves their assigned RBAC role (`admin`, `manager`, `employee`, `guest`) and `workspaceId`.
3. **Invited Members**: If an Admin invites a user email before they sign in with Clerk, Clerk login links `clerkId` to that existing invited `User` document so they automatically join the Admin workspace with their assigned role.
