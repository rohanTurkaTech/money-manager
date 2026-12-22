"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isValidEmail } from "@/lib/validators";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  const emailError = !email
    ? "Email address is required"
    : !isValidEmail(email)
    ? "Enter a valid email with postfix (e.g. name@domain.com or .in)"
    : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setServerError("");

    // Hard stop: never send invalid email to the server
    if (!isValidEmail(email)) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const responseText = await res.text();
      let data: any = {};
      try { data = responseText ? JSON.parse(responseText) : {}; } catch { throw new Error("Server returned an unexpected response. Please try again."); }
      if (!res.ok) {
        setServerError(data.error || "Failed to send OTP");
        return;
      }

      router.push("/verify-otp?email=" + encodeURIComponent(email.trim()));
    } catch {
      setServerError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h2 className="text-lg font-bold text-stone-800 text-center mb-1">Forgot Password</h2>
      <p className="text-xs text-stone-500 text-center mb-6">
        Enter your registered email to receive a 6-digit OTP
      </p>

      {serverError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs text-center font-semibold">
          {serverError}
          {serverError.toLowerCase().includes("register") && (
            <div className="mt-1">
              <Link href="/register" className="underline text-teal-700 font-bold">
                Register a new account →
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
            type="email"
            placeholder="rahul@gmail.com"
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched && emailError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={email}
            onBlur={() => setTouched(true)}
            onChange={(e) => {
              setServerError("");
              setEmail(e.target.value);
            }}
          />
          {touched && emailError && (
            <p className="text-[11px] font-medium text-rose-600 mt-1">{emailError}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-stone-50 text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Sending OTP..." : "Send OTP"}
        </button>
      </form>

      <p className="text-xs text-stone-500 text-center mt-6">
        Remember your password?{" "}
        <Link href="/login" className="text-teal-700 font-semibold hover:underline">
          Back to Login
        </Link>
      </p>
    </div>
  );
}
