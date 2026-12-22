"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { checkPasswordStrength, isStrongPassword } from "@/lib/validators";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") || "";
  const otp = searchParams.get("otp") || "";

  const [passwords, setPasswords] = useState({ newPassword: "", confirmPassword: "" });
  const [touched, setTouched] = useState({ newPassword: false, confirmPassword: false });
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  const strength = checkPasswordStrength(passwords.newPassword);
  const passwordError = !passwords.newPassword
    ? "New password is required"
    : !isStrongPassword(passwords.newPassword)
    ? "Password must meet all 4 strength rules below"
    : "";

  const confirmError = !passwords.confirmPassword
    ? "Please confirm your new password"
    : passwords.newPassword !== passwords.confirmPassword
    ? "Passwords do not match"
    : "";

  const isFormValid =
    isStrongPassword(passwords.newPassword) &&
    passwords.newPassword === passwords.confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ newPassword: true, confirmPassword: true });
    setServerError("");

    // Hard stop: never send weak password to the server
    if (!isFormValid) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          otp,
          newPassword: passwords.newPassword,
        }),
      });

      const responseText = await res.text();
      let data: any = {};
      try { data = responseText ? JSON.parse(responseText) : {}; } catch { throw new Error("Server returned an unexpected response. Please try again."); }
      if (!res.ok) {
        setServerError(data.error || "Password reset failed");
        return;
      }

      router.push("/login");
    } catch {
      setServerError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h2 className="text-lg font-bold text-stone-800 text-center mb-1">Set New Password</h2>
      <p className="text-xs text-stone-500 text-center mb-6">
        Create a strong new password for your account
      </p>

      {serverError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs text-center font-semibold">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
            New Password
          </label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="e.g. Rahul@123"
              className={
                "w-full pl-4 pr-14 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
                (touched.newPassword && passwordError
                  ? "border-rose-400 focus:border-rose-500"
                  : "border-stone-200 focus:border-teal-600")
              }
              value={passwords.newPassword}
              onBlur={() => setTouched((p) => ({ ...p, newPassword: true }))}
              onChange={(e) => {
                setServerError("");
                setPasswords({ ...passwords, newPassword: e.target.value });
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
            Confirm New Password
          </label>
          <input
            type={showPassword ? "text" : "password"}
            placeholder="Re-enter new password"
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched.confirmPassword && confirmError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={passwords.confirmPassword}
            onBlur={() => setTouched((p) => ({ ...p, confirmPassword: true }))}
            onChange={(e) => {
              setServerError("");
              setPasswords({ ...passwords, confirmPassword: e.target.value });
            }}
          />
          {touched.confirmPassword && confirmError && (
            <p className="text-[11px] font-medium text-rose-600 mt-1">{confirmError}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-stone-50 text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Updating Password..." : "Reset Password"}
        </button>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-center text-stone-500 text-xs">Loading...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
