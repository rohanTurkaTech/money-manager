"use client";

import React, { useState, useEffect, useCallback } from "react";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";

interface BudgetProgressItem {
  id: string;
  category: string;
  month: string;
  monthlyLimit: number;
  spent: number;
  remaining: number;
  percent: number;
  status: "safe" | "warning" | "exceeded";
}

interface BudgetResponse {
  workspaceId: string;
  workspaceName: string;
  canManage: boolean;
  month: string;
  budgets: BudgetProgressItem[];
  alerts: BudgetProgressItem[];
}

function formatInr(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export function BudgetPlannerCard({ refreshTrigger = 0 }: { refreshTrigger?: number }) {
  const expenseCategories = Object.keys(DEFAULT_CATEGORY_TREE.expense);
  const [data, setData] = useState<BudgetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState(expenseCategories[0] || "Food & Dining");
  const [limitInput, setLimitInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const loadBudgets = useCallback(async () => {
    setLoading(true);
    try {
      const wsId = typeof window !== "undefined" ? localStorage.getItem("mm_active_workspace") : null;
      const query = wsId ? `?workspaceId=${encodeURIComponent(wsId)}` : "";
      const res = await fetch(`/api/budgets${query}`);
      if (res.ok) {
        const json: BudgetResponse = await res.json();
        setData(json);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBudgets();
    window.addEventListener("mm:workspace-changed", loadBudgets);
    return () => window.removeEventListener("mm:workspace-changed", loadBudgets);
  }, [loadBudgets, refreshTrigger]);

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const num = Number(limitInput);
    if (!Number.isFinite(num) || num - 1 < 0) {
      setBanner({ tone: "err", text: "Enter a valid monthly budget amount (₹1 or more)." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: selectedCategory,
          monthlyLimit: num,
          workspaceId: data?.workspaceId,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: out.error || "Failed to save budget." });
        return;
      }
      setLimitInput("");
      setBanner({ tone: "ok", text: `Monthly budget saved for ${selectedCategory} (${formatInr(num)})` });
      await loadBudgets();
    } catch {
      setBanner({ tone: "err", text: "Network error while saving budget." });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBudget = async (category: string) => {
    setBanner(null);
    setSaving(true);
    try {
      const params = new URLSearchParams({ category });
      if (data?.workspaceId) params.set("workspaceId", data.workspaceId);
      const res = await fetch(`/api/budgets?${params.toString()}`, { method: "DELETE" });
      if (res.ok) {
        setBanner({ tone: "ok", text: `Removed budget limit for ${category}.` });
        await loadBudgets();
      }
    } catch {
      setBanner({ tone: "err", text: "Failed to remove budget." });
    } finally {
      setSaving(false);
    }
  };
  const alerts = data?.alerts || [];
  const budgets = data?.budgets || [];

  return React.createElement(
    "section",
    { className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-6" },
    React.createElement(
      "div",
      { className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4" },
      React.createElement(
        "div",
        null,
        React.createElement(
          "div",
          { className: "flex items-center gap-2" },
          React.createElement("h2", { className: "text-sm font-bold text-slate-900" }, "Monthly Category Budgets & Overspend Alerts"),
          data?.month
            ? React.createElement("span", { className: "rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600" }, data.month)
            : null
        ),
        React.createElement("p", { className: "mt-1 text-xs text-slate-500" }, "Track category spending against monthly caps with automatic 80% warning and 100% overspend alerts.")
      ),
      alerts.length > 0
        ? React.createElement(
            "span",
            { className: "rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[10.5px] font-bold uppercase tracking-wide text-rose-700" },
            `${alerts.length} Budget Alert${alerts.length > 1 ? "s" : ""}`
          )
        : React.createElement(
            "span",
            { className: "rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10.5px] font-bold uppercase tracking-wide text-emerald-700" },
            "Within Limits"
          )
    ),

    // Overspend & 80% Warning Banners
    alerts.length > 0
      ? React.createElement(
          "div",
          { className: "mt-4 space-y-2" },
          alerts.map((a) =>
            React.createElement(
              "div",
              {
                key: a.id,
                className: `flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  a.status === "exceeded"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`,
              },
              React.createElement(
                "span",
                null,
                a.status === "exceeded"
                  ? `🚨 Overspent: ${a.category} is at ${a.percent}% (${formatInr(a.spent)} / ${formatInr(a.monthlyLimit)})`
                  : `⚠️ Warning: ${a.category} reached ${a.percent}% of monthly budget (${formatInr(a.spent)} / ${formatInr(a.monthlyLimit)})`
              ),
              React.createElement(
                "span",
                { className: "font-mono text-[11px] font-bold" },
                a.remaining >= 0 ? `${formatInr(a.remaining)} left` : `${formatInr(Math.abs(a.remaining))} over`
              )
            )
          )
        )
      : null,

    banner
      ? React.createElement(
          "div",
          {
            className: `mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              banner.tone === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`,
          },
          banner.text
        )
      : null,

    // Admin Set/Update Budget Form
    data?.canManage
      ? React.createElement(
          "form",
          { onSubmit: handleSaveBudget, className: "mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center" },
          React.createElement(
            "div",
            { className: "relative sm:w-64" },
            React.createElement(
              "select",
              {
                value: selectedCategory,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setSelectedCategory(e.target.value),
                className: "w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-9 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white cursor-pointer",
              },
              expenseCategories.map((cat) => React.createElement("option", { key: cat, value: cat }, cat))
            ),
            React.createElement(
              "svg",
              {
                viewBox: "0 0 20 20",
                fill: "none",
                stroke: "currentColor",
                strokeWidth: "2",
                className: "pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500",
              },
              React.createElement("path", { d: "M6 8l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" })
            )
          ),
          React.createElement("input", {
            type: "number",
            min: "1",
            step: "1",
            value: limitInput,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setLimitInput(e.target.value),
            placeholder: "Monthly limit in ₹ (e.g. 5000)",
            className: "flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white",
          }),
          React.createElement(
            "button",
            {
              type: "submit",
              disabled: saving || !limitInput.trim(),
              className: "shrink-0 rounded-xl bg-[#0F6E61] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#0c594f] disabled:opacity-50 cursor-pointer",
            },
            saving ? "Saving..." : "Set Monthly Budget"
          )
        )
      : null,

    // Category Progress Grid
    loading
      ? React.createElement("p", { className: "mt-4 text-xs text-slate-400" }, "Loading workspace budgets...")
      : budgets.length === 0
      ? React.createElement(
          "p",
          { className: "mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 text-center text-xs text-slate-500" },
          "No monthly budgets configured yet. Workspace admins can set category limits above."
        )
      : React.createElement(
          "div",
          { className: "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" },
          budgets.map((b) => {
            const barWidth = Math.min(100, Math.max(4, b.percent));
            const barColor =
              b.status === "exceeded" ? "bg-rose-500" : b.status === "warning" ? "bg-amber-500" : "bg-[#0F6E61]";
            return React.createElement(
              "div",
              { key: b.id, className: "rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5" },
              React.createElement(
                "div",
                { className: "flex items-center justify-between gap-2" },
                React.createElement("span", { className: "text-xs font-bold text-slate-800 truncate" }, b.category),
                React.createElement(
                  "div",
                  { className: "flex items-center gap-1.5" },
                  React.createElement(
                    "span",
                    {
                      className: `rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        b.status === "exceeded"
                          ? "bg-rose-100 text-rose-700"
                          : b.status === "warning"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`,
                    },
                    `${b.percent}%`
                  ),
                  data?.canManage
                    ? React.createElement(
                        "button",
                        {
                          type: "button",
                          onClick: () => handleDeleteBudget(b.category),
                          title: "Remove budget",
                          className: "rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-400 hover:bg-rose-100 hover:text-rose-700 cursor-pointer",
                        },
                        "✕"
                      )
                    : null
                )
              ),
              React.createElement(
                "div",
                { className: "mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200" },
                React.createElement("div", {
                  className: `h-full rounded-full transition-all ${barColor}`,
                  style: { width: `${barWidth}%` },
                })
              ),
              React.createElement(
                "div",
                { className: "mt-2 flex items-center justify-between text-[11px] text-slate-500" },
                React.createElement("span", null, `${formatInr(b.spent)} spent`),
                React.createElement("span", { className: "font-semibold text-slate-700" }, `Cap: ${formatInr(b.monthlyLimit)}`)
              )
            );
          })
        )
  );
}
