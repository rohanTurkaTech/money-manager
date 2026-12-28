"use client";

import { useEffect, useMemo, useState } from "react";
import CsvImportModal from "@/components/CsvImportModal";

type Transaction = {
  _id: string;
  title?: string;
  description?: string;
  category?: string;
  subCategory?: string;
  subSubCategory?: string;
  paymentMode?: string;
  type: "income" | "expense";
  amount: number;
  date?: string;
  createdAt?: string;
  createdByName?: string;
  updatedByName?: string;
};
type Range = "today" | "yesterday" | "7d" | "30d" | "all" | "custom";

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export default function ExportPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [range, setRange] = useState<Range>("30d");
  const [start, setStart] = useState(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [canImport, setCanImport] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const syncTheme = (event?: Event) => setDarkMode(event instanceof CustomEvent ? Boolean(event.detail) : document.documentElement.dataset.theme === "dark");
    syncTheme();
    const frame = window.requestAnimationFrame(() => syncTheme());
    window.addEventListener("mm:theme-change", syncTheme);
    fetch("/api/transactions", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => { if (Array.isArray(data)) setTransactions(data); })
      .catch(() => setMessage("Could not load transactions. Please try again."))
      .finally(() => setLoading(false));
    fetch("/api/auth/me?recordSso=0", { cache: "no-store", credentials: "include" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setCanImport(Boolean(data?.user && data.user.role !== "guest")))
      .catch(() => setCanImport(false));
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("mm:theme-change", syncTheme); };
  }, []);

  const filtered = useMemo(() => transactions.filter((item) => {
    if (range === "all") return true;
    const value = new Date(item.date || item.createdAt || "");
    if (Number.isNaN(value.getTime())) return false;
    const day = value.toISOString().slice(0, 10);
    if (range === "custom") return day >= start && day <= end;
    const today = new Date();
    const todayKey = today.toISOString().slice(0, 10);
    if (range === "today") return day === todayKey;
    if (range === "yesterday") {
      today.setDate(today.getDate() - 1);
      return day === today.toISOString().slice(0, 10);
    }
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (range === "7d" ? 7 : 30));
    return value >= cutoff;
  }), [transactions, range, start, end]);

  const download = () => {
    setMessage("");
    if (!filtered.length) { setMessage("There are no transactions in this date range."); return; }
    const fields = ["Date", "Title", "Category", "Sub-category", "Detail", "Payment mode", "Type", "Amount (INR)", "Added by", "Edited by"];
    const rows = filtered.map((item) => [
      new Date(item.date || item.createdAt || "").toLocaleDateString("en-IN"),
      item.title || item.description || "Transaction", item.category || "General", item.subCategory,
      item.subSubCategory, item.paymentMode || "UPI", item.type, Number(item.amount || 0), item.createdByName, item.updatedByName,
    ].map(csvCell).join(","));
    const blob = new Blob([[fields.map(csvCell).join(","), ...rows].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `money-manager-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(`Downloaded ${filtered.length} transaction${filtered.length === 1 ? "" : "s"}.`);
  };

  return <><div className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-stone-800 sm:px-6 lg:px-9 lg:py-8">
    <div className="mx-auto w-full max-w-[1440px] space-y-6">
      <header>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-teal-700">Workspace tools</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Export transactions</h1>
        <p className="mt-1.5 text-sm text-stone-500">Create a clean CSV statement for your records.</p>
      </header>
      <section className="rounded-[24px] border border-stone-200/80 bg-white p-5 shadow-sm sm:p-7">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {([{ id: "today", label: "Today", caption: "Transactions from today" }, { id: "yesterday", label: "Yesterday", caption: "The previous calendar day" }, { id: "7d", label: "Last 7 days", caption: "A recent weekly view" }, { id: "30d", label: "Last 30 days", caption: "Your monthly statement" }, { id: "all", label: "All activity", caption: "Every transaction" }] as const).map((item) => <button key={item.id} onClick={() => setRange(item.id)} className={`rounded-2xl border p-4 text-left transition ${range === item.id ? "border-teal-500 bg-teal-50/70 ring-2 ring-teal-500/10" : "border-stone-200 bg-white hover:border-stone-300"}`}><span className="text-sm font-bold">{item.label}</span><span className="mt-1 block text-[11px] text-stone-500">{item.caption}</span></button>)}
        </div>
        <button onClick={() => setRange("custom")} className={`mt-3 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${range === "custom" ? "border-teal-500 bg-teal-50 text-teal-800" : "border-stone-200 bg-white text-stone-600 hover:border-stone-300"}`}>Choose custom dates</button>
        {range === "custom" && <div className="mt-4 grid max-w-xl gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-stone-600">From<input className="mt-1.5 block w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label><label className="text-xs font-semibold text-stone-600">To<input className="mt-1.5 block w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-stone-200/70 pt-5">
          <div><p className="text-sm font-bold">{loading ? "Loading transactions…" : `${filtered.length} transaction${filtered.length === 1 ? "" : "s"} selected`}</p><p className="mt-1 text-xs text-stone-500">Includes category, payment method, type and amount.</p></div>
          <div className="flex flex-wrap gap-2">
            {canImport && <button onClick={() => setCsvImportOpen(true)} className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-xs font-bold text-stone-700 transition hover:bg-stone-50">Import CSV <span className="ml-1">↑</span></button>}
            <button data-shortcut-target="export-download" disabled={loading || filtered.length === 0} onClick={download} className="rounded-xl bg-teal-700 px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45">Download CSV <span className="ml-2">↓</span></button>
          </div>
        </div>
        {message && <p role="status" className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-3 text-xs font-medium text-teal-900">{message}</p>}
      </section>
    </div>
  </div><CsvImportModal isOpen={csvImportOpen} onClose={() => setCsvImportOpen(false)} existingTransactions={transactions} onImportSuccess={() => {
    setCsvImportOpen(false);
    fetch("/api/transactions", { cache: "no-store" }).then((response) => response.json()).then((data) => { if (Array.isArray(data)) setTransactions(data); }).catch(() => {});
  }} darkMode={darkMode} /></>;
}
