"use client";

import { useEffect, useState } from "react";

export default function SettingsPage() {
  const [dark, setDark] = useState(false);
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || navigator.userAgent;
    setIsMac(/mac|iphone|ipad|ipod/i.test(platform));
    const sync = (event?: Event) => setDark(event instanceof CustomEvent ? Boolean(event.detail) : document.documentElement.dataset.theme === "dark");
    sync();
    const frame = window.requestAnimationFrame(() => sync());
    window.addEventListener("mm:theme-change", sync);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("mm:theme-change", sync); };
  }, []);

  const mod = isMac ? "Option" : "Alt";
  const primary = isMac ? "⌘" : "Ctrl";

  const shortcuts = [
    [`${primary} K`, "Open Command Palette (search any page or action)"],
    ["S", "Open / close searchable Keyboard Shortcuts guide"],
    ["G → D / T / N / A / X / P / S / M / H / F / L", "Quick Go-to menu (Dashboard, Transactions, New Transaction, Analytics, CSV Export, Profile, Settings, Members, History, Auth System, Log Out)"],
    [`${mod} (hold)`, "Show live shortcut overlay with unrecognized key detection"],
    [`${mod} D`, "Open Dashboard"],
    [`${mod} T`, "Open Transactions"],
    [`${mod} A`, "Open Analytics"],
    [`${mod} N`, "Open New Transaction page"],
    [`${mod} E`, "Switch to Expense (Transactions / New Transaction page)"],
    [`${mod} I`, "Switch to Income (Transactions / New Transaction page)"],
    [`${mod} U`, "Import CSV (Transactions page only)"],
    ["E", "Open CSV Export (Transactions / New Transaction, when no row selected)"],
    [`${mod} ⇧ E / I / A`, "Filter transactions: Expense only / Income only / All"],
    [`${mod} ⇧ T`, "Toggle Dark / Light theme"],
    [`${mod} M`, "Open Members (Admins & Managers)"],
    [`${mod} H`, "Open Edit & Activity History (Admins & Managers)"],
    [`${mod} B`, "Go back to previous page"],
    [`${mod} P`, "Open your Profile"],
    [`${mod} K`, "Open Money Manager AI Assistant"],
    [`${mod} V`, "Open / close Voice Assistant"],
    [`${mod} 1–9 / 0`, "Switch to workspaces 1–10"],
    [`${mod} ⇧ 1–9 / 0`, "Switch to workspaces 11–20"],
    [`${mod} S`, "Collapse or expand sidebar"],
    [`${mod} ⇧ L`, "Log out after confirmation"],
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-slate-900 sm:px-6 lg:px-9 lg:py-8">
      <div className="mx-auto w-full max-w-[1440px] space-y-6">
        <header>
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#0F6E61]">Preferences</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
          <p className="mt-1.5 text-sm text-slate-500">Tune your Money Manager workspace experience.</p>
        </header>
        <section className="rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-5">
            <div>
              <h2 className="text-sm font-bold">Appearance</h2>
              <p className="mt-1 text-xs text-slate-500">Choose the theme used across the workspace.</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">{dark ? "Dark mode" : "Light mode"}</span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              { mode: "light", title: "Light", text: "A bright, calm workspace for daytime." },
              { mode: "dark", title: "Dark", text: "A low-glare workspace for focused sessions." },
            ].map((option) => <button key={option.mode} onClick={() => {
              const next = option.mode === "dark";
              setDark(next);
              localStorage.setItem("mm_theme", next ? "dark" : "light");
              document.documentElement.dataset.theme = next ? "dark" : "light";
              window.dispatchEvent(new CustomEvent("mm:theme-change", { detail: next }));
            }} className={`rounded-2xl border p-4 text-left transition cursor-pointer ${dark === (option.mode === "dark") ? "border-[#0F6E61] bg-[#EAF6F1]/70 ring-2 ring-[#0F6E61]/15" : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className="text-sm font-bold">{option.title}</span><span className="mt-1 block text-xs text-slate-500">{option.text}</span>
            </button>)}
          </div>
        </section>

        <section className="rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold">Keyboard shortcuts</h2>
              <p className="mt-1 text-xs text-slate-500">
                Showing {isMac ? "macOS" : "Windows / Linux"} shortcuts. Press <kbd className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold">S</kbd> anytime for the searchable guide.
              </p>
            </div>
          </div>
          <div className="mt-4 divide-y divide-slate-200/70 rounded-2xl border border-slate-200/80 bg-white px-4">
            {shortcuts.map(([keys, description]) => (
              <div key={keys} className="flex items-center justify-between gap-4 py-3 text-xs">
                <span className="text-slate-600">{description}</span>
                <kbd className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-700">{keys}</kbd>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
