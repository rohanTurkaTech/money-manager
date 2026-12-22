"use client";

import { useEffect } from "react";
import { AuthenticateWithRedirectCallback, useUser } from "@clerk/nextjs";

export default function SSOCallbackPage() {
  const { isSignedIn } = useUser();

  useEffect(() => {
    if (isSignedIn) {
      sessionStorage.setItem("mm_tab_active", "1");
      window.location.replace("/");
    }
  }, [isSignedIn]);

  return (
    <div className="py-10 text-center space-y-2">
      <p className="text-sm font-semibold text-stone-700">Completing Google Sign-In...</p>
      <p className="text-xs text-stone-400">Redirecting to your workspace</p>
      <AuthenticateWithRedirectCallback
        signInForceRedirectUrl="/"
        signUpForceRedirectUrl="/"
        signInFallbackRedirectUrl="/"
        signUpFallbackRedirectUrl="/"
      />
    </div>
  );
}
