"use client";

import { useEffect } from "react";
import { AuthenticateWithRedirectCallback, useUser } from "@clerk/nextjs";

export default function SSOCallbackPage() {
  const { isLoaded, isSignedIn } = useUser();

  useEffect(() => {
    if (isLoaded && isSignedIn) {
      sessionStorage.setItem("mm_tab_active", "1");
      window.location.replace("/");
    }
  }, [isLoaded, isSignedIn]);

  return (
    <div className="py-10 text-center space-y-2">
      <div className="w-7 h-7 mx-auto rounded-full border-2 border-teal-700 border-t-transparent animate-spin" />
      <p className="text-sm font-semibold text-stone-700">Completing Google Sign-In...</p>
      <p className="text-xs text-stone-400">Redirecting to your workspace</p>
      <AuthenticateWithRedirectCallback
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        continueSignUpUrl="/sign-up"
        signInForceRedirectUrl="/"
        signUpForceRedirectUrl="/"
      />
    </div>
  );
}
