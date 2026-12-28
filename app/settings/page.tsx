"use client";

import React, { useEffect, useState, useCallback } from "react";

interface OpenAiKeyStatus {
  workspaceId: string;
  workspaceName: string;
  role: string;
  canManage: boolean;
  configured: boolean;
  maskedKey: string | null;
  updatedAt: string | null;
  hasEnvFallback: boolean;
}

export default function SettingsPage() {
  const [dark, setDark] = useState(false);
  const [isMac, setIsMac] = useState(false);

  const [keyStatus, setKeyStatus] = useState<OpenAiKeyStatus | null>(null);
  const [loadingKey, setLoadingKey] = useState(true);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [keyBanner, setKeyBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadKeyStatus = useCallback(async () => {
    setLoadingKey(true);
    try {
      const activeWsId = typeof window !== "undefined" ? localStorage.getItem("mm_active_workspace") : null;
      const query = activeWsId ? `?workspaceId=${encodeURIComponent(activeWsId)}` : "";
      const res = await fetch(`/api/workspaces/openai-key${query}`);
      if (res.ok) {
        const data: OpenAiKeyStatus = await res.json();
        setKeyStatus(data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingKey(false);
    }
  }, []);

  useEffect(() => {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ||
      navigator.platform ||
      navigator.userAgent;
    setIsMac(/mac|iphone|ipad|ipod/i.test(platform));
    const sync = (event?: Event) =>
      setDark(
        event instanceof CustomEvent
          ? Boolean(event.detail)
          : document.documentElement.dataset.theme === "dark"
      );
    sync();
    const frame = window.requestAnimationFrame(() => sync());
    window.addEventListener("mm:theme-change", sync);
    window.addEventListener("mm:workspace-changed", loadKeyStatus);
    loadKeyStatus();
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("mm:theme-change", sync);
      window.removeEventListener("mm:workspace-changed", loadKeyStatus);
    };
  }, [loadKeyStatus]);

  const handleSaveOpenAiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyBanner(null);
    const trimmed = apiKeyInput.trim();
    if (!trimmed.startsWith("sk-") || trimmed.length < 20) {
      setKeyBanner({ type: "err", text: "Enter a valid OpenAI API key starting with 'sk-'." });
      return;
    }

    setSavingKey(true);
    try {
      const res = await fetch("/api/workspaces/openai-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: trimmed,
          workspaceId: keyStatus?.workspaceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setKeyBanner({ type: "err", text: data.error || "Failed to save API key." });
        return;
      }
      setApiKeyInput("");
      setKeyBanner({ type: "ok", text: "Workspace OpenAI API key encrypted and saved!" });
      await loadKeyStatus();
    } catch {
      setKeyBanner({ type: "err", text: "Network error while saving OpenAI API key." });
    } finally {
      setSavingKey(false);
    }
  };

  const handleRemoveOpenAiKey = async () => {
    setKeyBanner(null);
    setSavingKey(true);
    try {
      const query = keyStatus?.workspaceId
        ? `?workspaceId=${encodeURIComponent(keyStatus.workspaceId)}`
        : "";
      const res = await fetch(`/api/workspaces/openai-key${query}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setKeyBanner({ type: "err", text: data.error || "Failed to remove API key." });
        return;
      }
      setKeyBanner({ type: "ok", text: "Custom workspace OpenAI API key removed." });
      await loadKeyStatus();
    } catch {
      setKeyBanner({ type: "err", text: "Network error while removing API key." });
    } finally {
      setSavingKey(false);
    }
  };
  const mod = isMac ? "Option" : "Alt";
  const primary = isMac ? "⌘" : "Ctrl";

  const shortcuts = [
    [`${primary} K`, "Open Command Palette (search any page or action)"],
    ["S", "Open / close searchable Keyboard Shortcuts guide"],
    ["G → D / T / N / A / X / P / S / M / H / F / L", "Quick Go-to menu"],
    [`${mod} D / T / A / N`, "Open Dashboard / Transactions / Analytics / New Transaction"],
    [`${mod} ⇧ T`, "Toggle Dark / Light theme"],
    [`${mod} M / H`, "Open Members / Edit & Activity History"],
    [`${mod} K / V`, "Open AI Assistant / Voice Assistant"],
  ];

  const badgeClass = keyStatus?.configured
    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
    : keyStatus?.hasEnvFallback
    ? "bg-amber-50 text-amber-700 border border-amber-200"
    : "bg-slate-100 text-slate-600";

  const badgeLabel = loadingKey
    ? "Checking..."
    : keyStatus?.configured
    ? "Workspace Key Active"
    : keyStatus?.hasEnvFallback
    ? "Using Server Default"
    : "Not Configured";

  return React.createElement(
    "div",
    { className: "min-h-screen bg-[#F8FAFC] px-4 py-6 text-slate-900 sm:px-6 lg:px-9 lg:py-8" },
    React.createElement(
      "div",
      { className: "mx-auto w-full max-w-[1440px] space-y-6" },
      React.createElement(
        "header",
        null,
        React.createElement("p", { className: "mb-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#0F6E61]" }, "Preferences"),
        React.createElement("h1", { className: "text-2xl font-bold tracking-tight sm:text-3xl" }, "Settings"),
        React.createElement("p", { className: "mt-1.5 text-sm text-slate-500" }, "Tune your Money Manager workspace experience.")
      ),
      React.createElement(
        "section",
        { className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-7" },
        React.createElement(
          "div",
          { className: "flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-5" },
          React.createElement(
            "div",
            null,
            React.createElement(
              "div",
              { className: "flex items-center gap-2" },
              React.createElement("h2", { className: "text-sm font-bold" }, "OpenAI API Key (Dynamic BYOK)"),
              keyStatus?.workspaceName
                ? React.createElement(
                    "span",
                    { className: "rounded-md bg-[#EAF6F1] px-2 py-0.5 text-[10px] font-bold text-[#0F6E61]" },
                    keyStatus.workspaceName
                  )
                : null
            ),
            React.createElement(
              "p",
              { className: "mt-1 text-xs text-slate-500" },
              "Configure a custom OpenAI key for AI Expense Chat, Voice Entry, and RAG Search in this workspace. Encrypted at rest."
            )
          ),
          React.createElement("span", { className: `rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide ${badgeClass}` }, badgeLabel)
        ),
        keyBanner
          ? React.createElement(
              "div",
              {
                className: `mt-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
                  keyBanner.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`,
              },
              keyBanner.text
            )
          : null,
        React.createElement(
          "div",
          { className: "mt-5 space-y-4" },
          keyStatus?.configured
            ? React.createElement(
                "div",
                { className: "flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3.5" },
                React.createElement(
                  "div",
                  null,
                  React.createElement("p", { className: "text-[11px] font-bold uppercase tracking-wider text-slate-400" }, "Stored Key (Masked)"),
                  React.createElement("p", { className: "mt-0.5 font-mono text-xs font-bold text-slate-800" }, keyStatus.maskedKey),
                  keyStatus.updatedAt
                    ? React.createElement("p", { className: "mt-0.5 text-[11px] text-slate-500" }, `Updated ${new Date(keyStatus.updatedAt).toLocaleString()}`)
                    : null
                ),
                keyStatus.canManage
                  ? React.createElement(
                      "button",
                      {
                        type: "button",
                        disabled: savingKey,
                        onClick: handleRemoveOpenAiKey,
                        className: "rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 cursor-pointer",
                      },
                      "Remove Key"
                    )
                  : null
              )
            : null,
          keyStatus?.canManage
            ? React.createElement(
                "form",
                { onSubmit: handleSaveOpenAiKey, className: "flex flex-col gap-3 sm:flex-row sm:items-center" },
                React.createElement(
                  "div",
                  { className: "relative flex-1" },
                  React.createElement("input", {
                    type: showKeyInput ? "text" : "password",
                    value: apiKeyInput,
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setApiKeyInput(e.target.value),
                    placeholder: keyStatus.configured
                      ? "Paste new OpenAI key (sk-...) to rotate existing key"
                      : "Paste your OpenAI API key (sk-proj-...)",
                    autoComplete: "off",
                    className: "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 pr-16 font-mono text-xs text-slate-800 outline-none transition focus:border-[#0F6E61] focus:bg-white focus:ring-2 focus:ring-[#0F6E61]/15",
                  }),
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: () => setShowKeyInput((v) => !v),
                      className: "absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[10px] font-bold uppercase text-slate-500 hover:bg-slate-200/70 cursor-pointer",
                    },
                    showKeyInput ? "Hide" : "Show"
                  )
                ),
                React.createElement(
                  "button",
                  {
                    type: "submit",
                    disabled: savingKey || !apiKeyInput.trim(),
                    className: "shrink-0 rounded-xl bg-[#0F6E61] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0c594f] disabled:opacity-50 cursor-pointer",
                  },
                  savingKey ? "Saving..." : keyStatus.configured ? "Update Key" : "Save API Key"
                )
              )
            : !loadingKey
            ? React.createElement("p", { className: "text-xs text-slate-500" }, "Only workspace Admins can add or rotate the OpenAI API key for this workspace.")
            : null
        )
      ),
      React.createElement(
        "section",
        { className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-7" },
        React.createElement(
          "div",
          { className: "flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-5" },
          React.createElement(
            "div",
            null,
            React.createElement("h2", { className: "text-sm font-bold" }, "Appearance"),
            React.createElement("p", { className: "mt-1 text-xs text-slate-500" }, "Choose the theme used across the workspace.")
          ),
          React.createElement("span", { className: "rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-600" }, dark ? "Dark mode" : "Light mode")
        ),
        React.createElement(
          "div",
          { className: "mt-5 grid gap-3 sm:grid-cols-2" },
          [
            { mode: "light", title: "Light", text: "A bright, calm workspace for daytime." },
            { mode: "dark", title: "Dark", text: "A low-glare workspace for focused sessions." },
          ].map((option) =>
            React.createElement(
              "button",
              {
                key: option.mode,
                onClick: () => {
                  const next = option.mode === "dark";
                  setDark(next);
                  localStorage.setItem("mm_theme", next ? "dark" : "light");
                  document.documentElement.dataset.theme = next ? "dark" : "light";
                  window.dispatchEvent(new CustomEvent("mm:theme-change", { detail: next }));
                },
                className: `rounded-2xl border p-4 text-left transition cursor-pointer ${
                  dark === (option.mode === "dark")
                    ? "border-[#0F6E61] bg-[#EAF6F1]/70 ring-2 ring-[#0F6E61]/15"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`,
              },
              React.createElement("span", { className: "text-sm font-bold" }, option.title),
              React.createElement("span", { className: "mt-1 block text-xs text-slate-500" }, option.text)
            )
          )
        )
      ),
      React.createElement(
        "section",
        { className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-7" },
        React.createElement("h2", { className: "text-sm font-bold" }, "Keyboard shortcuts"),
        React.createElement(
          "div",
          { className: "mt-4 divide-y divide-slate-200/70 rounded-2xl border border-slate-200/80 bg-white px-4" },
          shortcuts.map(([keys, description]) =>
            React.createElement(
              "div",
              { key: keys, className: "flex items-center justify-between gap-4 py-3 text-xs" },
              React.createElement("span", { className: "text-slate-600" }, description),
              React.createElement("kbd", { className: "shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[10px] font-semibold text-slate-700" }, keys)
            )
          )
        )
      )
    )
  );
}
