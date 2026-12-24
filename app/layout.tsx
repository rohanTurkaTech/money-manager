import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import KeyboardShortcutsModal from "@/components/KeyboardShortcutsModal";
import FingerprintTracker from "@/components/FingerprintTracker";
import { Plus_Jakarta_Sans } from "next/font/google";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata = {
  title: "Money Manager | Smart Finance Tracker",
  description: "Track your income and expenses effortlessly",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  const content = (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${jakarta.className} bg-slate-50 text-slate-900 antialiased`}
      >
        {children}
        <KeyboardShortcutsModal />
        <FingerprintTracker />
      </body>
    </html>
  );

  if (!publishableKey) {
    return content;
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      appearance={{
        options: { unsafe_disableDevelopmentModeWarnings: true },
      }}
    >
      {content}
    </ClerkProvider>
  );
}
