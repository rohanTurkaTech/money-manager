"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const isInvite = searchParams.get("invite") === "1";
  const initialEmail = searchParams.get("email") || "";

  const [status, setStatus] = useState<"loading" | "set_password" | "success" | "error">(
    isInvite ? "set_password" : "loading"
  );
  const [message, setMessage] = useState(
    isInvite
      ? "Confirm your email and create a password to activate your account."
      : "Verifying your email address..."
  );
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Verification token is missing from the URL.");
      return;
    }

    if (isInvite) return;

    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok) {
          setStatus("success");
          setMessage(data.message);
        } else {
          setStatus("error");
          setMessage(data.error || "Verification failed.");
        }
      })
      .catch(() => {
        setStatus("error");
        setMessage("Network error while verifying email.");
      });
  }, [token, isInvite]);

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus("success");
        setMessage(data.message);
        setTimeout(() => router.push("/login"), 1500);
      } else {
        setMessage(data.error || "Failed to verify and set password.");
      }
    } catch {
      setMessage("Network error while setting password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F3F4F1] px-4">
      <div className="max-w-md w-full bg-[#FAF9F6] border border-stone-200 rounded-2xl shadow-sm p-8 text-center space-y-4">
        <div className="text-4xl">
          {status === "loading" && "⏳"}
          {status === "set_password" && "🔐"}
          {status === "success" && "✅"}
          {status === "error" && "⚠️"}
        </div>

        <h1 className="text-xl font-bold text-stone-800">
          {status === "loading" && "Verifying Email"}
          {status === "set_password" && "Verify Email & Set Password"}
          {status === "success" && "Password Set! Redirecting to Login..."}
          {status === "error" && "Verification Issue"}
        </h1>

        <p className="text-xs text-stone-600">{message}</p>

        {status === "set_password" && (
          <form onSubmit={handleSetPassword} className="space-y-3 text-left pt-2">
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                placeholder="Enter your invited email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                New Password
              </label>
              <input
                type="password"
                required
                placeholder="e.g., Team@123"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Confirm Password
              </label>
              <input
                type="password"
                required
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-teal-600"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Activating..." : "Set Password & Continue to Login"}
            </button>
          </form>
        )}

        {(status === "success" || status === "error") && (
          <Link
            href="/login"
            className="inline-block w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition"
          >
            Go to Login
          </Link>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
