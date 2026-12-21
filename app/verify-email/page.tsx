"use client";

import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { checkPasswordStrength, isStrongPassword } from "@/lib/validators";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  useEffect(() => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("mm_tab_active");
    }
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  }, []);
  const token = searchParams.get("token");
  const isInvite = searchParams.get("invite") === "1";
  const invitedEmail = searchParams.get("email") || "";

  const [status, setStatus] = useState<"ready" | "success" | "error">(
    token ? "ready" : "error"
  );
  const [message, setMessage] = useState(
    !token
      ? "Verification token is missing from the URL."
      : isInvite
      ? "Your email is locked below. Create a strong password meeting all 4 rules to activate your account."
      : "Click the button below to confirm and verify your email address."
  );

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({ password: false, confirmPassword: false });
  const [submitting, setSubmitting] = useState(false);

  const strength = checkPasswordStrength(password);
  const passwordError = !password
    ? "Password is required"
    : !isStrongPassword(password)
    ? "Password must meet all 4 strength rules below"
    : "";

  const confirmError = !confirmPassword
    ? "Please confirm your password"
    : password !== confirmPassword
    ? "Passwords do not match"
    : "";

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    if (isInvite) {
      setTouched({ password: true, confirmPassword: true });
      if (!isStrongPassword(password) || password !== confirmPassword) {
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isInvite ? { token, email: invitedEmail, password } : { token }),
      });
      const data = await res.json();

      if (res.ok) {
        try {
          sessionStorage.clear();
          await fetch("/api/auth/logout", { method: "POST" });
        } catch {}

        setStatus("success");
        setMessage(data.message);
        setTimeout(() => {
          window.location.replace("/login");
        }, 1500);
      } else {
        if (res.status !== 410) setStatus("error");
        setMessage(data.error || "Verification failed.");
      }
    } catch {
      setStatus("error");
      setMessage("Network error while verifying email.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F3F4F1] px-4">
      <div className="max-w-md w-full bg-[#FAF9F6] border border-stone-200 rounded-2xl shadow-sm p-8 text-center space-y-4">
        <div className="text-4xl">
          {status === "ready" && (isInvite ? "🔐" : "✉️")}
          {status === "success" && "✅"}
          {status === "error" && "⚠️"}
        </div>

        <h1 className="text-xl font-bold text-stone-800">
          {status === "ready" && (isInvite ? "Verify Email & Set Password" : "Verify Your Email")}
          {status === "success" && "Account Verified! Redirecting..."}
          {status === "error" && "Verification Issue"}
        </h1>

        <p className="text-xs text-stone-600">{message}</p>

        {status === "ready" && isInvite && (
          <form onSubmit={handleVerifySubmit} noValidate className="space-y-4 text-left pt-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                Invited Email (Locked)
              </label>
              <input
                type="email"
                value={invitedEmail}
                disabled
                className="w-full px-4 py-2.5 bg-stone-200/70 border border-stone-300 rounded-xl text-sm text-stone-500 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="e.g. Rahul@123"
                  value={password}
                  onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                  onChange={(e) => setPassword(e.target.value)}
                  className={
                    "w-full pl-4 pr-14 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 focus:bg-white focus:outline-none transition " +
                    (touched.password && passwordError
                      ? "border-rose-400 focus:border-rose-500"
                      : "border-stone-200 focus:border-teal-600")
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-stone-500 hover:text-stone-800 cursor-pointer"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              {touched.password && passwordError && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">{passwordError}</p>
              )}

              <div className="mt-2 grid grid-cols-2 gap-1 bg-stone-100/70 border border-stone-200/70 rounded-xl p-2.5 text-[11px]">
                <p className={strength.minLength ? "text-teal-700 font-semibold" : "text-stone-400"}>
                  {strength.minLength ? "✓" : "○"} 6+ characters
                </p>
                <p className={strength.hasLetter ? "text-teal-700 font-semibold" : "text-stone-400"}>
                  {strength.hasLetter ? "✓" : "○"} 1 Letter (A-Z)
                </p>
                <p className={strength.hasNumber ? "text-teal-700 font-semibold" : "text-stone-400"}>
                  {strength.hasNumber ? "✓" : "○"} 1 Number (0-9)
                </p>
                <p className={strength.hasSpecial ? "text-teal-700 font-semibold" : "text-stone-400"}>
                  {strength.hasSpecial ? "✓" : "○"} 1 Special (@#$)
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Re-enter password"
                value={confirmPassword}
                onBlur={() => setTouched((p) => ({ ...p, confirmPassword: true }))}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={
                  "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 focus:bg-white focus:outline-none transition " +
                  (touched.confirmPassword && confirmError
                    ? "border-rose-400 focus:border-rose-500"
                    : "border-stone-200 focus:border-teal-600")
                }
              />
              {touched.confirmPassword && confirmError && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">{confirmError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Verifying & Activating..." : "Verify & Set Password"}
            </button>
          </form>
        )}

        {status === "ready" && !isInvite && (
          <form onSubmit={handleVerifySubmit} className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Verifying..." : "Confirm & Verify Email"}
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
