"use client";

import React, { useState, useEffect, useCallback } from "react";
import { DEFAULT_CATEGORY_TREE } from "@/lib/categories";

type ReminderType = "receive" | "pay" | "reminder";
type ReminderRepeat = "none" | "daily" | "weekly" | "monthly" | "yearly";
type FilterTab = "all" | "receive" | "pay" | "reminder" | "due" | "done";

interface ReminderRecord {
  id: string;
  type: ReminderType;
  title: string;
  partyName: string;
  amount: number;
  category: string;
  paymentMode: string;
  dueDate: string;
  repeat: ReminderRepeat;
  status: "pending" | "done";
  isDue: boolean;
}

interface RemindersResponse {
  workspaceId: string;
  workspaceName: string;
  canManage: boolean;
  today: string;
  summary: {
    totalToReceive: number;
    totalToPay: number;
    dueCount: number;
  };
  items: ReminderRecord[];
}

function formatInr(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export default function RemindersPage() {
  const [data, setData] = useState<RemindersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");

  // Form states (Add & Edit)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<ReminderType>("receive");
  const [title, setTitle] = useState("");
  const [partyName, setPartyName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Client Payments");
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [repeat, setRepeat] = useState<ReminderRepeat>("none");
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const loadReminders = useCallback(async () => {
    setLoading(true);
    try {
      const wsId = typeof window !== "undefined" ? localStorage.getItem("mm_active_workspace") : null;
      const query = wsId ? `?workspaceId=${encodeURIComponent(wsId)}` : "";
      const res = await fetch(`/api/reminders${query}`);
      if (res.ok) {
        const json: RemindersResponse = await res.json();
        setData(json);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReminders();
    window.addEventListener("mm:workspace-changed", loadReminders);
    window.addEventListener("mm:reminders-updated", loadReminders);
    return () => {
      window.removeEventListener("mm:workspace-changed", loadReminders);
      window.removeEventListener("mm:reminders-updated", loadReminders);
    };
  }, [loadReminders]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setPartyName("");
    setAmount("");
    setRepeat("none");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!title.trim()) {
      setBanner({ tone: "err", text: "Please enter a title or payment note." });
      return;
    }

    setSaving(true);
    try {
      const method = editingId ? "PATCH" : "POST";
      const payload = editingId
        ? {
            action: "edit",
            id: editingId,
            title: title.trim(),
            partyName: partyName.trim(),
            amount: Number(amount) || 0,
            category,
            dueDate,
            repeat,
            workspaceId: data?.workspaceId,
          }
        : {
            type,
            title: title.trim(),
            partyName: partyName.trim(),
            amount: Number(amount) || 0,
            category,
            paymentMode,
            dueDate,
            repeat,
            workspaceId: data?.workspaceId,
          };

      const res = await fetch("/api/reminders", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const out = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: out.error || "Failed to save reminder." });
        return;
      }

      resetForm();
      setBanner({
        tone: "ok",
        text: editingId ? "Reminder updated!" : "Added to Reminders & Dues! Sidebar alert synced.",
      });
      await loadReminders();
      window.dispatchEvent(new CustomEvent("mm:reminders-updated"));
    } catch {
      setBanner({ tone: "err", text: "Network error while saving." });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDone = async (item: ReminderRecord) => {
    setBanner(null);
    setSaving(true);
    try {
      const res = await fetch("/api/reminders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "mark_done",
          id: item.id,
          workspaceId: data?.workspaceId,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setBanner({ tone: "err", text: out.error || "Failed to mark done." });
        return;
      }
      const msg = out.convertedToTransaction
        ? `Settled "${item.title}" and added to ${item.type === "receive" ? "Income" : "Expense"} transactions!`
        : `Marked "${item.title}" as Done!`;
      setBanner({ tone: "ok", text: msg });
      await loadReminders();
      window.dispatchEvent(new CustomEvent("mm:reminders-updated"));
    } catch {
      setBanner({ tone: "err", text: "Network error while settling item." });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBanner(null);
    setSaving(true);
    try {
      const params = new URLSearchParams({ id });
      if (data?.workspaceId) params.set("workspaceId", data.workspaceId);
      const res = await fetch(`/api/reminders?${params.toString()}`, { method: "DELETE" });
      if (res.ok) {
        setBanner({ tone: "ok", text: "Removed from Reminders & Dues." });
        await loadReminders();
        window.dispatchEvent(new CustomEvent("mm:reminders-updated"));
      }
    } finally {
      setSaving(false);
    }
  };
  const categoryOptions =
    type === "receive"
      ? Object.keys(DEFAULT_CATEGORY_TREE.income)
      : Object.keys(DEFAULT_CATEGORY_TREE.expense);

  const items = data?.items || [];
  const filteredItems = items.filter((item) => {
    if (activeTab === "done") return item.status === "done";
    if (activeTab === "due") return item.isDue;
    if (activeTab === "receive") return item.status === "pending" && item.type === "receive";
    if (activeTab === "pay") return item.status === "pending" && item.type === "pay";
    if (activeTab === "reminder") return item.status === "pending" && item.type === "reminder";
    return item.status === "pending";
  });

  const summary = data?.summary || { totalToReceive: 0, totalToPay: 0, dueCount: 0 };

  return React.createElement(
    "div",
    { className: "min-h-screen bg-[#F8FAFC] px-4 py-6 text-slate-900 sm:px-6 lg:px-9 lg:py-8" },
    React.createElement(
      "div",
      { className: "mx-auto w-full max-w-[1440px] space-y-6" },
      React.createElement(
        "header",
        { className: "flex flex-wrap items-center justify-between gap-3" },
        React.createElement(
          "div",
          null,
          React.createElement("p", { className: "mb-1 text-[10px] font-bold uppercase tracking-[.18em] text-[#0F6E61]" }, "Obligations & Scheduled Bills"),
          React.createElement("h1", { className: "text-2xl font-bold tracking-tight sm:text-3xl" }, "Reminders & Dues"),
          React.createElement(
            "p",
            { className: "mt-1 text-xs text-slate-500 sm:text-sm" },
            "Pending receivables & payables stay isolated here until marked Done—then automatically convert into Income or Expense."
          )
        ),
        data?.workspaceName
          ? React.createElement("span", { className: "rounded-full bg-[#EAF6F1] px-3.5 py-1.5 text-xs font-bold text-[#0F6E61]" }, data.workspaceName)
          : null
      ),
      React.createElement(
        "div",
        { className: "grid gap-4 sm:grid-cols-3" },
        React.createElement(
          "div",
          { className: "rounded-[20px] border border-emerald-200/80 bg-white p-5 shadow-xs" },
          React.createElement("p", { className: "text-[11px] font-bold uppercase tracking-wider text-emerald-700" }, "Total To Receive (Pending)"),
          React.createElement("p", { className: "mt-1.5 text-2xl font-extrabold text-slate-900" }, formatInr(summary.totalToReceive)),
          React.createElement("p", { className: "mt-1 text-xs text-slate-500" }, "Incoming payments awaiting settlement")
        ),
        React.createElement(
          "div",
          { className: "rounded-[20px] border border-amber-200/80 bg-white p-5 shadow-xs" },
          React.createElement("p", { className: "text-[11px] font-bold uppercase tracking-wider text-amber-700" }, "Total To Pay (Pending)"),
          React.createElement("p", { className: "mt-1.5 text-2xl font-extrabold text-slate-900" }, formatInr(summary.totalToPay)),
          React.createElement("p", { className: "mt-1 text-xs text-slate-500" }, "Upcoming bills & payables due")
        ),
        React.createElement(
          "div",
          { className: `rounded-[20px] border p-5 shadow-xs ${summary.dueCount > 0 ? "border-rose-300 bg-rose-50/60" : "border-slate-200 bg-white"}` },
          React.createElement("p", { className: "text-[11px] font-bold uppercase tracking-wider text-rose-700" }, "Due Today / Overdue"),
          React.createElement("p", { className: "mt-1.5 text-2xl font-extrabold text-slate-900" }, `${summary.dueCount} Item${summary.dueCount === 1 ? "" : "s"}`),
          React.createElement("p", { className: "mt-1 text-xs text-slate-500" }, summary.dueCount > 0 ? "Action needed today" : "All caught up for today")
        )
      ),
      banner
        ? React.createElement(
            "div",
            {
              className: `rounded-xl border px-4 py-3 text-xs font-semibold ${
                banner.tone === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`,
            },
            banner.text
          )
        : null,
      data?.canManage
        ? React.createElement(
            "form",
            {
              onSubmit: handleSubmit,
              className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-6 space-y-4",
            },
            React.createElement(
              "div",
              { className: "flex flex-wrap items-center justify-between gap-2" },
              React.createElement("h2", { className: "text-sm font-bold text-slate-900" }, editingId ? "Edit Reminder / Due" : "Add Payment Due or Reminder"),
              React.createElement(
                "div",
                { className: "flex gap-1.5 rounded-xl bg-slate-100 p-1" },
                ([
                  { id: "receive", label: "To Receive (+)" },
                  { id: "pay", label: "To Pay (-)" },
                  { id: "reminder", label: "Reminder Only" },
                ] as const).map((opt) =>
                  React.createElement(
                    "button",
                    {
                      key: opt.id,
                      type: "button",
                      onClick: () => {
                        setType(opt.id);
                        setCategory(opt.id === "receive" ? "Client Payments" : "Bills & Utilities");
                      },
                      className: `rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                        type === opt.id ? "bg-[#0F6E61] text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                      }`,
                    },
                    opt.label
                  )
                )
              )
            ),
            React.createElement(
              "div",
              { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-5" },
              React.createElement("input", {
                type: "text",
                value: title,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value),
                placeholder: type === "receive" ? "Title (e.g. Website Invoice)" : type === "pay" ? "Title (e.g. Office Rent)" : "Reminder title",
                className: "rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white",
              }),
              React.createElement("input", {
                type: "text",
                value: partyName,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPartyName(e.target.value),
                placeholder: type === "receive" ? "From (Client / Person)" : "To (Vendor / Person)",
                className: "rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white",
              }),
              React.createElement("input", {
                type: "number",
                min: "0",
                step: "1",
                value: amount,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setAmount(e.target.value),
                placeholder: "Amount in ₹",
                className: "rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white",
              }),
              React.createElement("input", {
                type: "date",
                value: dueDate,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDueDate(e.target.value),
                className: "rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white",
              }),
              React.createElement(
                "div",
                { className: "relative" },
                React.createElement(
                  "select",
                  {
                    value: repeat,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setRepeat(e.target.value as ReminderRepeat),
                    className: "w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-9 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#0F6E61] focus:bg-white cursor-pointer",
                  },
                  React.createElement("option", { value: "none" }, "One-time (No Repeat)"),
                  React.createElement("option", { value: "daily" }, "Repeat: Daily"),
                  React.createElement("option", { value: "weekly" }, "Repeat: Weekly"),
                  React.createElement("option", { value: "monthly" }, "Repeat: Monthly"),
                  React.createElement("option", { value: "yearly" }, "Repeat: Yearly")
                ),
                React.createElement(
                  "svg",
                  { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: "2", className: "pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" },
                  React.createElement("path", { d: "M6 8l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" })
                )
              )
            ),
            React.createElement(
              "div",
              { className: "flex flex-wrap items-center justify-between gap-3" },
              React.createElement(
                "div",
                { className: "flex flex-wrap gap-2" },
                React.createElement(
                  "div",
                  { className: "relative" },
                  React.createElement(
                    "select",
                    {
                      value: category,
                      onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setCategory(e.target.value),
                      className: "appearance-none rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-9 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#0F6E61] cursor-pointer",
                    },
                    categoryOptions.map((c) => React.createElement("option", { key: c, value: c }, c))
                  ),
                  React.createElement(
                    "svg",
                    { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: "2", className: "pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" },
                    React.createElement("path", { d: "M6 8l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" })
                  )
                ),
                React.createElement(
                  "div",
                  { className: "relative" },
                  React.createElement(
                    "select",
                    {
                      value: paymentMode,
                      onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setPaymentMode(e.target.value),
                      className: "appearance-none rounded-xl border border-slate-200 bg-slate-50 pl-3.5 pr-9 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-[#0F6E61] cursor-pointer",
                    },
                    ["UPI", "Bank", "Cash", "Card", "Cheque"].map((m) => React.createElement("option", { key: m, value: m }, m))
                  ),
                  React.createElement(
                    "svg",
                    { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", strokeWidth: "2", className: "pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" },
                    React.createElement("path", { d: "M6 8l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" })
                  )
                )
              ),
              React.createElement(
                "div",
                { className: "flex gap-2" },
                editingId
                  ? React.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: resetForm,
                        className: "rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer",
                      },
                      "Cancel"
                    )
                  : null,
                React.createElement(
                  "button",
                  {
                    type: "submit",
                    disabled: saving,
                    className: "rounded-xl bg-[#0F6E61] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#0c594f] disabled:opacity-50 cursor-pointer",
                  },
                  saving ? "Saving..." : editingId ? "Update Reminder" : "Add Reminder"
                )
              )
            )
          )
        : null,
      React.createElement(
        "section",
        { className: "rounded-[22px] border border-[#E2E8F0] bg-white p-5 shadow-[0_3px_14px_rgba(15,23,42,.025)] sm:p-6 space-y-4" },
        React.createElement(
          "div",
          { className: "flex flex-wrap gap-2" },
          ([
            { id: "all", label: "All Pending" },
            { id: "due", label: `Due / Overdue (${summary.dueCount})` },
            { id: "receive", label: "To Receive" },
            { id: "pay", label: "To Pay" },
            { id: "reminder", label: "Reminders" },
            { id: "done", label: "Completed (Done)" },
          ] as const).map((tab) =>
            React.createElement(
              "button",
              {
                key: tab.id,
                type: "button",
                onClick: () => setActiveTab(tab.id),
                className: `rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-[#0F6E61] text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`,
              },
              tab.label
            )
          )
        ),
        loading
          ? React.createElement("p", { className: "py-6 text-center text-xs text-slate-400" }, "Loading reminders...")
          : filteredItems.length === 0
          ? React.createElement(
              "p",
              { className: "rounded-2xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500" },
              "No items in this view. Add a receivable, payable, or custom reminder above."
            )
          : React.createElement(
              "div",
              { className: "divide-y divide-slate-200/70" },
              filteredItems.map((item) => {
                const badgeStyle =
                  item.type === "receive"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : item.type === "pay"
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-sky-50 text-sky-700 border-sky-200";
                const badgeLabel =
                  item.type === "receive" ? "TO RECEIVE" : item.type === "pay" ? "TO PAY" : "REMINDER";

                return React.createElement(
                  "div",
                  {
                    key: item.id,
                    className: `flex flex-wrap items-center justify-between gap-3 py-3.5 ${
                      item.isDue ? "rounded-xl bg-rose-50/60 px-3" : ""
                    }`,
                  },
                  React.createElement(
                    "div",
                    { className: "space-y-1" },
                    React.createElement(
                      "div",
                      { className: "flex flex-wrap items-center gap-2" },
                      React.createElement("span", { className: `rounded-md border px-2 py-0.5 text-[10px] font-bold ${badgeStyle}` }, badgeLabel),
                      React.createElement("span", { className: "text-sm font-bold text-slate-900" }, item.title),
                      item.partyName
                        ? React.createElement("span", { className: "text-xs font-medium text-slate-500" }, `• ${item.partyName}`)
                        : null,
                      item.isDue
                        ? React.createElement("span", { className: "rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white" }, "DUE")
                        : null,
                      item.repeat !== "none"
                        ? React.createElement("span", { className: "rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600" }, item.repeat)
                        : null
                    ),
                    React.createElement(
                      "p",
                      { className: "text-xs text-slate-500" },
                      `Due: ${item.dueDate} • ${item.category} • ${item.paymentMode}`
                    )
                  ),
                  React.createElement(
                    "div",
                    { className: "flex items-center gap-2" },
                    item.amount > 0
                      ? React.createElement(
                          "span",
                          {
                            className: `mr-2 font-mono text-sm font-extrabold ${
                              item.type === "receive" ? "text-emerald-700" : "text-slate-900"
                            }`,
                          },
                          formatInr(item.amount)
                        )
                      : null,
                    item.status === "pending" && data?.canManage
                      ? React.createElement(
                          "button",
                          {
                            type: "button",
                            disabled: saving,
                            onClick: () => handleMarkDone(item),
                            className: "rounded-xl bg-[#0F6E61] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0c594f] cursor-pointer",
                          },
                          item.type === "receive" ? "✓ Received (Done)" : item.type === "pay" ? "✓ Paid (Done)" : "✓ Mark Done"
                        )
                      : null,
                    item.status === "pending" && data?.canManage
                      ? React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: () => {
                              setEditingId(item.id);
                              setType(item.type);
                              setTitle(item.title);
                              setPartyName(item.partyName);
                              setAmount(String(item.amount || ""));
                              setCategory(item.category);
                              setDueDate(item.dueDate);
                              setRepeat(item.repeat);
                            },
                            className: "rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer",
                          },
                          "Edit"
                        )
                      : null,
                    data?.canManage
                      ? React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: () => handleDelete(item.id),
                            className: "rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer",
                          },
                          "Delete"
                        )
                      : null
                  )
                );
              })
            )
      )
    )
  );
}
