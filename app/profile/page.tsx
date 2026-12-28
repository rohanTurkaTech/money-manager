"use client";

import { useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";

type Profile = {
  id?: string;
  name: string;
  email: string;
  role?: string;
  workspaceName?: string;
  authProvider?: string;
  isSuperAdmin?: boolean;
};

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [passkeys, setPasskeys] = useState<Array<{ credentialID: string; deviceName: string; createdAt: string }>>([]);
  const [pkLoading, setPkLoading] = useState(false);
  const [pkMessage, setPkMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const loadPasskeys = async () => {
    try {
      const res = await fetch("/api/auth/passkey/register", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPasskeys(data.passkeys || []);
      }
    } catch {}
  };

  useEffect(() => {
    fetch("/api/auth/me?recordSso=0", { cache: "no-store", credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load profile");
        const data = await response.json();
        setProfile(data.user);
      })
      .catch(() => {
        try {
          const cached = sessionStorage.getItem("mm_cached_user");
          if (cached) setProfile(JSON.parse(cached));
        } catch {}
      })
      .finally(() => setLoading(false));
    loadPasskeys();
  }, []);

  const handleRegisterPasskey = async () => {
    setPkLoading(true);
    setPkMessage(null);
    try {
      const optRes = await fetch("/api/auth/passkey/register", { cache: "no-store" });
      const optData = await optRes.json();
      if (!optRes.ok) {
        setPkMessage({ tone: "err", text: optData.error || "Could not start passkey setup." });
        return;
      }
      const credential = await startRegistration({ optionsJSON: optData.options });
      const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
      const verifyRes = await fetch("/api/auth/passkey/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credential,
          deviceName: isMac ? "MacBook Touch ID" : "Device Passkey",
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setPkMessage({ tone: "err", text: verifyData.error || "Passkey verification failed." });
        return;
      }
      setPasskeys(verifyData.passkeys || []);
      setPkMessage({ tone: "ok", text: "Passkey registered! You can now sign in with Touch ID / device PIN." });
    } catch (err: any) {
      setPkMessage({
        tone: "err",
        text: err?.name === "NotAllowedError" ? "Passkey prompt was cancelled." : err?.message || "Passkey setup failed.",
      });
    } finally {
      setPkLoading(false);
    }
  };

  const handleRemovePasskey = async (credentialID: string) => {
    setPkMessage(null);
    try {
      const res = await fetch("/api/auth/passkey/register", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentialID }),
      });
      const text = await res.text();
      let data: any = {};
      try { data = text ? JSON.parse(text) : {}; } catch {}
      if (res.ok) {
        setPasskeys((prev) => prev.filter((p) => p.credentialID !== credentialID));
        setPkMessage({ tone: "ok", text: data.message || "Passkey removed." });
      } else {
        setPkMessage({ tone: "err", text: data.error || "Could not remove passkey." });
      }
    } catch {
      setPkMessage({ tone: "err", text: "Network error while removing passkey." });
    }
  };

  const initials = profile?.name?.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "MM";

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-stone-800 sm:px-6 lg:px-9 lg:py-8">
      <div className="mx-auto w-full max-w-[1440px] space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Account</p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Your profile</h1>
            <p className="mt-1.5 text-sm text-stone-500">Personal details and workspace access in one place.</p>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800">{profile?.isSuperAdmin ? "Super admin" : profile?.role || "Workspace member"}</span>
        </header>

        <section className="overflow-hidden rounded-[26px] border border-stone-200/80 bg-white shadow-sm">
          <div className="h-28 bg-[radial-gradient(circle_at_80%_20%,rgba(108,190,161,.48),transparent_30%),linear-gradient(120deg,#143d35,#0f766e_55%,#a3d8bd)] sm:h-36" />
          <div className="px-5 pb-6 sm:px-8">
            <div className="-mt-10 flex flex-wrap items-end justify-between gap-4 sm:-mt-12">
              <div className="grid h-20 w-20 place-items-center rounded-[24px] border-[5px] border-white bg-gradient-to-br from-teal-700 to-emerald-500 text-xl font-bold text-white shadow-md sm:h-24 sm:w-24 sm:text-2xl">{initials}</div>
              {!loading && profile?.role && <span className="mb-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-teal-800">{profile.role}</span>}
            </div>
            <h2 className="mt-4 text-xl font-bold tracking-tight">{loading ? "Loading your details…" : profile?.name || "Profile unavailable"}</h2>
            <p className="mt-1 text-sm text-stone-500">{profile?.email || "Sign in again to load your account details."}</p>

            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-stone-200/80 bg-white/80 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.12em] text-stone-400">Full name</p>
                <p className="mt-2 text-sm font-semibold">{profile?.name || "—"}</p>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white/80 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.12em] text-stone-400">Email address</p>
                <p className="mt-2 break-all text-sm font-semibold">{profile?.email || "—"}</p>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white/80 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.12em] text-stone-400">Current workspace</p>
                <p className="mt-2 text-sm font-semibold">{profile?.workspaceName || "Active workspace"}</p>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white/80 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.12em] text-stone-400">Sign-in method</p>
                <p className="mt-2 text-sm font-semibold">{profile?.authProvider === "clerk" ? "Google / Clerk" : "Email, Password & Passkey"}</p>
              </div>
            </div>
            {profile?.isSuperAdmin && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-900">You have super admin access across workspaces.</p>}
          </div>
        </section>

        <section className="rounded-[26px] border border-stone-200/80 bg-white p-5 shadow-sm sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.16em] text-teal-700">Passwordless Security</p>
              <h2 className="mt-1 text-lg font-bold text-stone-800">Passkeys & Biometric Login</h2>
              <p className="mt-1 text-xs text-stone-500">Sign in faster using MacBook Touch ID, Face ID, or your device PIN without typing a password.</p>
            </div>
            <button
              type="button"
              disabled={pkLoading}
              onClick={handleRegisterPasskey}
              className="rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
            >
              {pkLoading ? "Waiting for Touch ID..." : "+ Register Passkey"}
            </button>
          </div>

          {pkMessage && (
            <div className={"rounded-xl border px-3.5 py-2.5 text-xs font-semibold " + (pkMessage.tone === "ok" ? "border-teal-200 bg-teal-50 text-teal-800" : "border-rose-200 bg-rose-50 text-rose-700")}>
              {pkMessage.text}
            </div>
          )}

          {passkeys.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-4 text-xs text-stone-500">
              No passkeys registered yet. Click <strong>+ Register Passkey</strong> to enable Touch ID / device sign-in.
            </p>
          ) : (
            <div className="space-y-2">
              {passkeys.map((pk) => (
                <div key={pk.credentialID} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/60 px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-stone-800">🔐 {pk.deviceName}</p>
                    <p className="text-[11px] text-stone-500">Added {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString() : "recently"}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemovePasskey(pk.credentialID)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <p className="text-xs text-stone-400">Profile details are managed by your Money Manager account.</p>
      </div>
    </div>
  );
}
