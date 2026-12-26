"use client";

import { useEffect, useState } from "react";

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
  }, []);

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
                <p className="mt-2 text-sm font-semibold">{profile?.authProvider === "clerk" ? "Google / Clerk" : "Email and password"}</p>
              </div>
            </div>
            {profile?.isSuperAdmin && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-900">You have super admin access across workspaces.</p>}
          </div>
        </section>
        <p className="text-xs text-stone-400">Profile details are managed by your Money Manager account.</p>
      </div>
    </div>
  );
}
