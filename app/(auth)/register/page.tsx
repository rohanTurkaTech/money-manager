"use client";

import ClerkGoogleButton from "@/components/ClerkGoogleButton";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  isValidEmail,
  isValidName,
  checkPasswordStrength,
  isStrongPassword,
} from "@/lib/validators";

export default function RegisterPage() {
  const router = useRouter();
  const nameRef = useRef<HTMLInputElement | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash.includes("protect-check")) {
      window.location.replace("/sign-up" + window.location.hash);
      return;
    }
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyL" || e.key.toLowerCase() === "l" || e.key === "¬")) {
        e.preventDefault();
        router.push("/login");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  const nameError = !formData.name
    ? "Full name is required"
    : !isValidName(formData.name)
    ? "Only letters allowed (minimum 3 characters, no numbers/symbols)"
    : "";

  const emailError = !formData.email
    ? "Email address is required"
    : !isValidEmail(formData.email)
    ? "Enter a valid email with postfix (e.g. name@domain.com or .in)"
    : "";

  const strength = checkPasswordStrength(formData.password);
  const passwordError = !formData.password
    ? "Password is required"
    : !isStrongPassword(formData.password)
    ? "Password must meet all 4 strength rules below"
    : "";

  const confirmError = !formData.confirmPassword
    ? "Please confirm your password"
    : formData.password !== formData.confirmPassword
    ? "Passwords do not match"
    : "";

  const isFormValid =
    isValidName(formData.name) &&
    isValidEmail(formData.email) &&
    isStrongPassword(formData.password) &&
    formData.password === formData.confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
    });
    setServerError("");

    // Hard stop: never send invalid data to the server
    if (!isFormValid) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name.trim(),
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
        setServerError(data.error || "Registration failed");
        return;
      }

      if (data.autoVerified) {
        sessionStorage.setItem("mm_tab_active", "1");
        window.location.href = "/";
        return;
      }

      router.push("/login?registered=1");
    } catch {
      setServerError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {serverError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs text-center font-semibold">
          {serverError}
          {serverError.toLowerCase().includes("login") && (
            <div className="mt-1">
              <Link href="/login" className="underline text-teal-700 font-bold">
                Go to Login →
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
            Full Name
          </label>
          <input
            ref={nameRef}
            
            type="text"
            placeholder="Rahul"
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched.name && nameError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={formData.name}
            onBlur={() => setTouched((p) => ({ ...p, name: true }))}
            onChange={(e) => {
              setServerError("");
              setFormData({ ...formData, name: e.target.value });
            }}
          />
          {touched.name && nameError && (
            <p className="text-[11px] font-medium text-rose-600 mt-1">{nameError}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
            Email Address
          </label>
          <input
            type="email"
            placeholder="rahul@gmail.com"
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched.email && emailError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={formData.email}
            onBlur={() => setTouched((p) => ({ ...p, email: true }))}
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
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
            Password
          </label>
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
              onBlur={() => setTouched((p) => ({ ...p, password: true }))}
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
            className={
              "w-full px-4 py-2.5 bg-stone-100/80 border rounded-xl text-sm text-stone-800 placeholder:text-stone-400 focus:bg-white focus:outline-none transition " +
              (touched.confirmPassword && confirmError
                ? "border-rose-400 focus:border-rose-500"
                : "border-stone-200 focus:border-teal-600")
            }
            value={formData.confirmPassword}
            onBlur={() => setTouched((p) => ({ ...p, confirmPassword: true }))}
            onChange={(e) => {
              setServerError("");
              setFormData({ ...formData, confirmPassword: e.target.value });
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
          {loading ? "Creating Account..." : "Create Account"}
        </button>
      </form>
      <ClerkGoogleButton label="Sign up with Google" />
    </div>
  );
}
