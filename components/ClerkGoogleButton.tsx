"use client";

import { useState } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import { useSignIn } from "@clerk/nextjs/legacy";

export default function ClerkGoogleButton({ label = "Continue with Google" }: { label?: string }) {
  const { isLoaded, signIn } = useSignIn();
  const { signOut } = useClerk();
  const { isSignedIn } = useUser();
  const [ssoError, setSsoError] = useState("");
  const [starting, setStarting] = useState(false);

  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return null;
  }

  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (
    typeof window !== "undefined" &&
    publishableKey.startsWith("pk_test_") &&
    window.location.hostname.endsWith(".workers.dev")
  ) {
    return (
      <p className="mt-4 text-center text-xs text-stone-500">
        Google SSO is available on localhost; use Email &amp; Password on this preview domain
      </p>
    );
  }

  const handleGoogleAuth = async () => {
    if (starting) return;
    setSsoError("");
    setStarting(true);

    try {
      if (isSignedIn) {
        await Promise.race([
          signOut(),
          new Promise((resolve) => setTimeout(resolve, 1200)),
        ]);
      }

      // A stale email/password cookie takes precedence over Clerk in getAuthSession().
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });

      if (!isLoaded || !signIn) {
        window.location.href = "/sign-in";
        return;
      }

      const origin = window.location.origin;
      await signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: `${origin}/sso-callback`,
        redirectUrlComplete: `${origin}/`,
      });
      setStarting(false);
    } catch (err: any) {
      const msg = err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || err?.message;
      if (msg) {
        setSsoError(msg);
        setStarting(false);
      } else {
        window.location.href = "/sign-in";
      }
    }
  };

  return (
    <div className="mt-5">
      <div className="relative flex items-center justify-center mb-3.5">
        <div className="border-t border-stone-200 w-full" />
        <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
          or
        </span>
        <div className="border-t border-stone-200 w-full" />
      </div>

      {ssoError && (
        <p className="mb-2.5 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-center">
          {ssoError}
        </p>
      )}

      <button
        type="button"
        disabled={starting}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleGoogleAuth}
        className="w-full py-2.5 px-4 bg-stone-100/80 hover:bg-stone-100 text-stone-800 border border-stone-200 text-sm font-semibold rounded-xl flex items-center justify-center gap-2.5 transition disabled:opacity-50 cursor-pointer"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.05 21.2 7.24 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.03 14.04c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.18H1.02C.37 7.47 0 8.92 0 10.45s.37 2.98 1.02 4.27l4.01-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.79 0 3.41.62 4.68 1.82l3.51-3.51C18.07 1.19 15.3 0 12 0 7.24 0 3.05 2.8 1.02 6.82l4.01 3.14c.98-2.94 3.73-5.21 6.97-5.21Z"
          />
        </svg>
        {starting ? "Connecting to Google..." : label}
      </button>
    </div>
  );
}
