"use client";

import Link from "next/link";
import { SignUp } from "@clerk/nextjs";

export default function ClerkSignUpPage() {
  return (
    <div className="flex flex-col items-center gap-3">
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        forceRedirectUrl="/"
        fallbackRedirectUrl="/"
        appearance={{
          options: { elevation: "flush" },
          variables: {
            colorPrimary: "#0f766e",
            colorForeground: "#292524",
            colorMutedForeground: "#78716c",
            colorBackground: "transparent",
            borderRadius: "0.75rem",
            fontFamily: "inherit",
          },
          elements: {
            rootBox: "w-full",
            cardBox: "shadow-none w-full border-0 bg-transparent",
            card: "shadow-none border-0 bg-transparent p-0 w-full",
            headerTitle: "hidden",
            headerSubtitle: "hidden",
            socialButtonsBlockButton:
              "bg-stone-100/80 hover:bg-stone-100 border border-stone-200 text-stone-800 font-semibold text-sm rounded-xl py-2.5 shadow-none transition",
            formFieldLabel:
              "text-xs font-semibold uppercase tracking-wider text-stone-500",
            formFieldInput:
              "px-4 py-2.5 bg-stone-100/80 border border-stone-200 rounded-xl text-sm text-stone-800 focus:bg-white focus:border-teal-600 shadow-none",
            formButtonPrimary:
              "w-full py-3 bg-teal-700 hover:bg-teal-800 text-stone-50 text-sm font-semibold rounded-xl shadow-sm transition",
            footerAction: "text-xs text-stone-500",
            footerActionLink: "text-teal-700 font-semibold hover:underline",
          },
        }}
      />
      <Link
        href="/register"
        className="text-xs font-semibold text-teal-700 hover:underline transition pt-1"
      >
        ← Back to Standard Registration
      </Link>
    </div>
  );
}
