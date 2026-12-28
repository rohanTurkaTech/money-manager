"use client";

import ClerkGoogleButton from "@/components/ClerkGoogleButton";
import { startAuthentication } from "@simplewebauthn/browser";
// import { useAuth } from "@clerk/nextjs";
import { Suspense, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  isValidEmail,
  checkPasswordStrength,
  isStrongPassword,
} from "@/lib/validators";

function LoginFormContent() {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement | null>(null);
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get("registered") === "1";

  const [formData, setFormData] = useState({ email: "", password: "" });
  const [touched, setTouched] = useState({ email: false, password: false });
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  const handlePasskeyLogin = async () => {
    setServerError("");
    setPasskeyLoading(true);
    try {
      const query = formData.email.trim() ? `?email=${encodeURIComponent(formData.email.trim())}` : "";
      const optRes = await fetch(`/api/auth/passkey/login${query}`, { cache: "no-store" });
      const optText = await optRes.text();
      let optData: any = {};
      try { optData = optText ? JSON.parse(optText) : {}; } catch {
        setServerError("Server returned an invalid response. Please refresh and try again.");
        return;
      }
      if (!optRes.ok || !optData.options) {
        setServerError(optData.error || "Could not start passkey sign-in.");
        return;
      }
      const credential = await startAuthentication({ optionsJSON: optData.options });
      const verifyRes = await fetch("/api/auth/passkey/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });
      const verifyText = await verifyRes.text();
      let verifyData: any = {};
      try { verifyData = verifyText ? JSON.parse(verifyText) : {}; } catch {
        setServerError("Server returned an invalid response during verification.");
        return;
      }
      if (!verifyRes.ok) {
        setServerError(verifyData.error || "Passkey sign-in failed.");
        return;
      }
      try { sessionStorage.removeItem("mm_cached_user"); } catch {}
      sessionStorage.setItem("mm_tab_active", "1");
      window.location.href = "/";
    } catch (err: any) {
      if (err && err.name !== "NotAllowedError") {
        setServerError(err.message || "Passkey authentication failed.");
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  const emailError = !formData.email
    ? "Email is required"
    : !isValidEmail(formData.email)
    ? "Enter a valid email with postfix (e.g. name@domain.com or .in)"
    : "";

  const strength = checkPasswordStrength(formData.password);
  const passwordError = !formData.password
    ? "Password is required"
    : !isStrongPassword(formData.password)
    ? "Password must be 6+ chars with a letter, number & special character"
    : "";

  useEffect(() => {
    emailRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyR" || e.key.toLowerCase() === "r" || e.key === "®")) {
        e.preventDefault();
        router.push("/register");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const isFormValid = isValidEmail(formData.email) && isStrongPassword(formData.password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ email: true, password: true });
    setServerError("");

    if (!isFormValid) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formData.email.trim(),
          password: formData.password,
        }),
      });

      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        setServerError("Server returned an unexpected response. Please refresh and try again.");
        return;
      }
      if (!res.ok) {
        setServerError(data.error || "Login failed");
        return;
      }

      try { sessionStorage.removeItem("mm_cached_user"); } catch {}
      sessionStorage.setItem("mm_tab_active", "1");
      window.location.href = "/";
    } catch (err: any) {
      setServerError(err?.message || "Network error. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {justRegistered && !serverError && (
        <div className="mb-4 p-3 bg-teal-50 border border-teal-200 rounded-xl text-teal-800 text-xs text-center font-semibold">
          Account created! Please check your email and click the verification link (valid for 10 minutes) before signing in.
        </div>
      )}

      {serverError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs text-center font-semibold">
          {serverError}
          {serverError.toLowerCase().includes("register") && (
            <div className="mt-1">
              <Link href="/register" className="underline text-teal-700 font-bold">
                Create an account now →
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
            Email Address
          </label>
          <input
            ref={emailRef}
            
            type="email"
            placeholder="rahul@gmail.com"
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched.email && emailError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={formData.email}
            onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
            onChange={(e) => {
              setServerError("");
              setFormData({ ...formData, email: e.target.value });
            }}
          />
          {touched.email && emailError && (
            <p className="text-[11px] font-medium text-rose-600 mt-1">{emailError}</p>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Forgot Password?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="e.g. Rahul@123"
              className={
                "w-full pl-4 pr-14 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
                (touched.password && passwordError
                  ? "border-rose-400 focus:border-rose-500"
                  : "border-stone-200 focus:border-teal-600")
              }
              value={formData.password}
              onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
              onChange={(e) => {
                setServerError("");
                setFormData({ ...formData, password: e.target.value });
              }}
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

          {formData.password.length > 0 && (
            <div className="mt-2 grid grid-cols-2 gap-1 bg-stone-100/70 border border-stone-200/70 rounded-xl p-2 text-[11px]">
              <p className={strength.minLength ? "text-teal-700 font-semibold" : "text-stone-400"}>
                {strength.minLength ? "✓" : "○"} 6+ chars
              </p>
              <p className={strength.hasLetter ? "text-teal-700 font-semibold" : "text-stone-400"}>
                {strength.hasLetter ? "✓" : "○"} 1 Letter
              </p>
              <p className={strength.hasNumber ? "text-teal-700 font-semibold" : "text-stone-400"}>
                {strength.hasNumber ? "✓" : "○"} 1 Number
              </p>
              <p className={strength.hasSpecial ? "text-teal-700 font-semibold" : "text-stone-400"}>
                {strength.hasSpecial ? "✓" : "○"} 1 Special (@#$)
              </p>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-stone-50 text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>
      <button
        type="button"
        disabled={passkeyLoading || loading}
        onClick={handlePasskeyLogin}
        className="mt-3 w-full py-2.5 px-4 bg-teal-50/70 hover:bg-teal-100/70 border border-teal-200/90 text-teal-900 text-sm font-semibold rounded-xl shadow-xs transition flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
      >
        {passkeyLoading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-700/30 border-t-teal-700" />
        ) : (
          <svg className="h-4 w-4 text-teal-700 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
            <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
            <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
            <path d="M2 12a10 10 0 0 1 18-6" />
            <path d="M2 16h.01" />
            <path d="M21.8 16c.2-2 .131-5.354 0-6" />
            <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
            <path d="M8.65 22c.21-.66.45-1.32.57-2" />
            <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
          </svg>
        )}
        <span>{passkeyLoading ? "Verifying Passkey..." : "Sign in with Passkey"}</span>
      </button>
      <ClerkGoogleButton label="Continue with Google" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="py-8 text-center text-sm text-stone-500">Loading...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
