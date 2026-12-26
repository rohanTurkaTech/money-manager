"use client";

import { useEffect, useState } from "react";

export default function SettingsPage() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const sync = (event?: Event) => setDark(event instanceof CustomEvent ? Boolean(event.detail) : document.documentElement.dataset.theme === "dark");
    sync();
    const frame = window.requestAnimationFrame(() => sync());
    window.addEventListener("mm:theme-change", sync);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("mm:theme-change", sync); };
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-stone-800 sm:px-6 lg:px-9 lg:py-8">
      <div className="mx-auto w-full max-w-[1440px] space-y-6">
        <header>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Preferences</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
          <p className="mt-1.5 text-sm text-stone-500">Tune your Money Manager workspace experience.</p>
        </header>
        <section className="rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200/70 pb-5">
            <div>
              <h2 className="text-sm font-bold">Appearance</h2>
              <p className="mt-1 text-xs text-stone-500">Choose the theme used across the workspace.</p>
            </div>
            <span className="rounded-full bg-stone-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-stone-600">{dark ? "Dark mode" : "Light mode"}</span>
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
            }} className={`rounded-2xl border p-4 text-left transition ${dark === (option.mode === "dark") ? "border-teal-500 bg-teal-50/70 ring-2 ring-teal-500/10" : "border-stone-200 bg-white hover:border-stone-300"}`}>
              <span className="text-sm font-bold">{option.title}</span><span className="mt-1 block text-xs text-stone-500">{option.text}</span>
            </button>)}
          </div>
        </section>

        <section className="rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-sm font-bold">Keyboard shortcuts</h2>
          <p className="mt-1 text-xs text-stone-500">Navigate quickly from anywhere in the app.</p>
          <div className="mt-4 divide-y divide-stone-200/70 rounded-2xl border border-stone-200/80 bg-white/80 px-4">
            {[["⌥ D", "Open Dashboard"], ["⌥ T", "Open transaction history"], ["⌥ A", "Add a transaction"], ["⌥ 1–9 / 0", "Switch to workspaces 1–10"], ["⌥ ⇧ 1–9 / 0", "Switch to workspaces 11–20"], ["⌥ P", "Open your profile"], ["⌥ ⇧ L", "Ask to log out"], ["⌥ S", "Collapse or expand the sidebar"], ["⌘ K", "Search workspace pages"], ["S", "Open keyboard shortcut guide"]].map(([keys, description]) => <div key={keys} className="flex items-center justify-between gap-4 py-3 text-xs"><span className="text-stone-600">{description}</span><kbd className="rounded-md border border-stone-200 bg-stone-50 px-2 py-1 font-mono text-[10px] font-semibold text-stone-700">{keys}</kbd></div>)}
          </div>
        </section>
      </div>
    </div>
  );
}
