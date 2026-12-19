"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface Transaction {
  _id: string;
  title?: string;
  amount: number;
  type: "income" | "expense";
  category?: string;
  subCategory?: string;
  paymentMode?: string;
  date?: string;
  createdAt?: string;
}

type DatePreset = "ALL" | "TODAY" | "LAST_DAY" | "LAST_WEEK" | "LAST_MONTH" | "CUSTOM";

const INCOME_COLORS = ["#0d9488", "#10b981", "#0284c7", "#059669", "#14b8a6", "#34d399"];
const EXPENSE_COLORS = ["#e11d48", "#f59e0b", "#6366f1", "#ec4899", "#f97316", "#8b5cf6", "#0ea5e9"];

function EnterpriseBreakdownCard({
  title,
  subtitle,
  total,
  totalLabel,
  items,
  colors,
  accentTextClass,
  badgeBgClass,
}: {
  title: string;
  subtitle: string;
  total: number;
  totalLabel: string;
  items: { label: string; value: number }[];
  colors: string[];
  accentTextClass: string;
  badgeBgClass: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  const size = 190;
  const strokeWidth = 26;
  const center = size / 2;
  const radius = center - strokeWidth / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedFraction = 0;
  const segments = items.map((item, idx) => {
    const fraction = total > 0 ? item.value / total : 0;
    const strokeDasharray = `${fraction * circumference} ${circumference}`;
    const strokeDashoffset = -accumulatedFraction * circumference;
    accumulatedFraction += fraction;

    const pctText =
      fraction > 0 && fraction < 0.01 ? "<1%" : `${Math.round(fraction * 100)}%`;

    return {
      ...item,
      color: colors[idx % colors.length],
      fraction,
      pctText,
      barWidth: total > 0 ? Math.max(3, Math.round(fraction * 100)) : 0,
      strokeDasharray,
      strokeDashoffset,
    };
  });

  const activeItem = segments.find((s) => s.label === hovered);

  return (
    <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-6 flex flex-col justify-between space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-stone-800">{title}</h2>
          <p className="text-xs text-stone-400 mt-0.5">{subtitle}</p>
        </div>
        <span className={`text-base font-bold ${accentTextClass}`}>
          ₹{total.toLocaleString("en-IN")}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-stone-400 py-14 text-center">
          No records found for the selected date range.
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-5 flex flex-col items-center justify-center">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="transparent"
                  stroke="#e7e5e4"
                  strokeWidth={strokeWidth}
                />
                {segments.map((seg) => (
                  <circle
                    key={seg.label}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth={hovered === seg.label ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={seg.strokeDasharray}
                    strokeDashoffset={seg.strokeDashoffset}
                    onMouseEnter={() => setHovered(seg.label)}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer transition-all duration-200"
                    style={{
                      opacity: hovered && hovered !== seg.label ? 0.55 : 1,
                    }}
                  >
                    <title>
                      {seg.label}: ₹{seg.value.toLocaleString("en-IN")} ({seg.pctText})
                    </title>
                  </circle>
                ))}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 truncate max-w-[100px]">
                  {activeItem ? activeItem.label : totalLabel}
                </span>
                <span className="text-sm font-extrabold text-stone-800 mt-0.5">
                  ₹{(activeItem ? activeItem.value : total).toLocaleString("en-IN")}
                </span>
                {activeItem && (
                  <span className={`text-[11px] font-bold mt-0.5 ${accentTextClass}`}>
                    {activeItem.pctText}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="md:col-span-7 space-y-3 max-h-72 overflow-y-auto pr-1">
            {segments.map((seg) => (
              <div
                key={seg.label}
                onMouseEnter={() => setHovered(seg.label)}
                onMouseLeave={() => setHovered(null)}
                className={
                  "p-2.5 rounded-xl border transition cursor-pointer " +
                  (hovered === seg.label
                    ? "bg-white border-stone-300 shadow-xs"
                    : "bg-stone-100/70 border-stone-200/70")
                }
              >
                <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="font-semibold text-stone-700 truncate">{seg.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-bold text-stone-800">
                      ₹{seg.value.toLocaleString("en-IN")}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${badgeBgClass}`}
                    >
                      {seg.pctText}
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 bg-stone-200/80 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${seg.barWidth}%`,
                      backgroundColor: seg.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  const router = useRouter();
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.code === "KeyB" || e.key.toLowerCase() === "b" || e.key === "∫")) {
        e.preventDefault();
        router.push("/");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [router]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const todayIso = new Date().toISOString().split("T")[0];
  const [datePreset, setDatePreset] = useState<DatePreset>("ALL");
  const [customStart, setCustomStart] = useState<string>(todayIso);
  const [customEnd, setCustomEnd] = useState<string>(todayIso);

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem("mm_transactions_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setTransactions(parsed);
          setHasLoadedOnce(true);
        }
      }
    } catch {}

    fetch("/api/transactions")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setTransactions(data);
          try {
            sessionStorage.setItem("mm_transactions_cache", JSON.stringify(data));
          } catch {}
        }
      })
      .finally(() => setHasLoadedOnce(true));
  }, []);

  // Instant Client-Side Date Filtering (Zero Loading Delay)
  const filteredTransactions = useMemo(() => {
    if (datePreset === "ALL") return transactions;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    return transactions.filter((t) => {
      const raw = t.date || t.createdAt;
      if (!raw) return false;
      const d = new Date(raw);
      if (isNaN(d.getTime())) return false;

      if (datePreset === "TODAY") {
        return d >= startOfToday && d <= endOfToday;
      }

      if (datePreset === "LAST_DAY") {
        const startYesterday = new Date(startOfToday);
        startYesterday.setDate(startYesterday.getDate() - 1);
        const endYesterday = new Date(endOfToday);
        endYesterday.setDate(endYesterday.getDate() - 1);
        return d >= startYesterday && d <= endYesterday;
      }

      if (datePreset === "LAST_WEEK") {
        const sevenDaysAgo = new Date(startOfToday);
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
        return d >= sevenDaysAgo && d <= endOfToday;
      }

      if (datePreset === "LAST_MONTH") {
        const thirtyDaysAgo = new Date(startOfToday);
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
        return d >= thirtyDaysAgo && d <= endOfToday;
      }

      if (datePreset === "CUSTOM") {
        const start = customStart ? new Date(`${customStart}T00:00:00`) : null;
        const end = customEnd ? new Date(`${customEnd}T23:59:59.999`) : null;
        if (start && d < start) return false;
        if (end && d > end) return false;
        return true;
      }

      return true;
    });
  }, [transactions, datePreset, customStart, customEnd]);

  const incomeTx = filteredTransactions.filter((t) => t.type === "income");
  const expenseTx = filteredTransactions.filter((t) => t.type === "expense");

  const totalIncome = incomeTx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalExpense = expenseTx.reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalBalance = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0
      ? Math.max(0, Math.round(((totalIncome - totalExpense) / totalIncome) * 100))
      : 0;

  const groupByCategory = (list: Transaction[]) => {
    const map: Record<string, number> = {};
    for (const t of list) {
      const cat = t.category || "General";
      map[cat] = (map[cat] || 0) + Number(t.amount || 0);
    }
    return Object.entries(map)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  };

  const incomeCategories = groupByCategory(incomeTx);
  const expenseCategories = groupByCategory(expenseTx);

  const modeMap: Record<string, number> = {};
  for (const t of expenseTx) {
    const mode = t.paymentMode || "UPI";
    modeMap[mode] = (modeMap[mode] || 0) + Number(t.amount || 0);
  }
  const expenseModes = Object.entries(modeMap)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const incomeModeMap: Record<string, number> = {};
  for (const t of incomeTx) {
    const mode = t.paymentMode || "UPI";
    incomeModeMap[mode] = (incomeModeMap[mode] || 0) + Number(t.amount || 0);
  }
  const incomeModes = Object.entries(incomeModeMap)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const presetOptions: { id: DatePreset; label: string }[] = [
    { id: "ALL", label: "All Time" },
    { id: "TODAY", label: "Today" },
    { id: "LAST_DAY", label: "Yesterday" },
    { id: "LAST_WEEK", label: "Last Week" },
    { id: "LAST_MONTH", label: "Last Month" },
    { id: "CUSTOM", label: "Custom Date" },
  ];

  return (
    <div className="min-h-screen bg-[#F3F4F1] text-stone-800 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header + Instant Date Range Filter Bar */}
        <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-stone-800">
                📊 Complete Financial Visual Analytics
              </h1>
              <p className="text-xs text-stone-500 mt-1">
                Category-wise breakdown of Income sources, Expense categories, and Payment modes.
              </p>
            </div>
            <Link
              href="/"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl transition"
            >
              ← Back to Dashboard
            </Link>
          </div>

          {/* Date Filter Pills + Custom Range Picker */}
          <div className="pt-3 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {presetOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDatePreset(opt.id)}
                  className={
                    "px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer " +
                    (datePreset === opt.id
                      ? "bg-teal-700 text-white shadow-xs"
                      : "bg-stone-100 hover:bg-stone-200/80 text-stone-700 border border-stone-200/70")
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {datePreset === "CUSTOM" && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-stone-500 font-semibold">From:</span>
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-stone-300 rounded-xl text-xs font-medium text-stone-800 focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-stone-500 font-semibold">To:</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-stone-300 rounded-xl text-xs font-medium text-stone-800 focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 4 Executive Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Balance
            </p>
            <p
              className={`text-2xl font-bold mt-1.5 ${
                totalBalance >= 0 ? "text-stone-800" : "text-rose-600"
              }`}
            >
              ₹{totalBalance.toLocaleString("en-IN")}
            </p>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Income ({incomeTx.length})
            </p>
            <p className="text-2xl font-bold text-teal-600 mt-1.5">
              ₹{totalIncome.toLocaleString("en-IN")}
            </p>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Expense ({expenseTx.length})
            </p>
            <p className="text-2xl font-bold text-rose-600 mt-1.5">
              ₹{totalExpense.toLocaleString("en-IN")}
            </p>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Net Savings Rate
            </p>
            <p className="text-2xl font-bold text-sky-600 mt-1.5">{savingsRate}%</p>
          </div>
        </div>

        {/* Two Enterprise Donut + Horizontal Bar Charts Side by Side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <EnterpriseBreakdownCard
            title="Income Sources Breakdown"
            subtitle="Where your company income came from"
            total={totalIncome}
            totalLabel="Total Income"
            items={incomeCategories}
            colors={INCOME_COLORS}
            accentTextClass="text-teal-600"
            badgeBgClass="bg-teal-100 text-teal-800"
          />

          <EnterpriseBreakdownCard
            title="Expense Categories Breakdown"
            subtitle="Where your company money was spent"
            total={totalExpense}
            totalLabel="Total Spend"
            items={expenseCategories}
            colors={EXPENSE_COLORS}
            accentTextClass="text-rose-600"
            badgeBgClass="bg-rose-100 text-rose-800"
          />
        </div>

        {/* Income & Spending by Payment Mode Side-by-Side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-stone-800">
                  Income by Payment Mode
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Where funds were received (UPI, Bank, Cash & Custom)
                </p>
              </div>
              <span className="text-sm font-bold text-teal-600">
                ₹{totalIncome.toLocaleString("en-IN")}
              </span>
            </div>

            {!hasLoadedOnce && incomeModes.length === 0 ? null : incomeModes.length === 0 ? (
              <p className="text-xs text-stone-400 py-6 text-center">
                No income records for this period.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {incomeModes.map((m) => {
                  const pct =
                    totalIncome > 0 && m.value > 0 && m.value / totalIncome < 0.01
                      ? "<1%"
                      : `${totalIncome > 0 ? Math.round((m.value / totalIncome) * 100) : 0}%`;
                  const barPct =
                    totalIncome > 0 ? Math.max(4, Math.round((m.value / totalIncome) * 100)) : 0;

                  return (
                    <div
                      key={m.label}
                      className="bg-stone-100/80 border border-stone-200/70 rounded-xl p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-stone-700">{m.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px] font-bold">
                          {pct}
                        </span>
                      </div>
                      <p className="text-base font-bold text-stone-800">
                        ₹{m.value.toLocaleString("en-IN")}
                      </p>
                      <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600 rounded-full transition-all duration-300"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200/80 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-stone-800">
                  Spending by Payment Mode
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Where money was spent (UPI, Cash, Card & Custom)
                </p>
              </div>
              <span className="text-sm font-bold text-rose-600">
                ₹{totalExpense.toLocaleString("en-IN")}
              </span>
            </div>

            {!hasLoadedOnce && expenseModes.length === 0 ? null : expenseModes.length === 0 ? (
              <p className="text-xs text-stone-400 py-6 text-center">
                No expense records for this period.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {expenseModes.map((m) => {
                  const pct =
                    totalExpense > 0 && m.value > 0 && m.value / totalExpense < 0.01
                      ? "<1%"
                      : `${totalExpense > 0 ? Math.round((m.value / totalExpense) * 100) : 0}%`;
                  const barPct =
                    totalExpense > 0
                      ? Math.max(4, Math.round((m.value / totalExpense) * 100))
                      : 0;

                  return (
                    <div
                      key={m.label}
                      className="bg-stone-100/80 border border-stone-200/70 rounded-xl p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-stone-700">{m.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                          {pct}
                        </span>
                      </div>
                      <p className="text-base font-bold text-stone-800">
                        ₹{m.value.toLocaleString("en-IN")}
                      </p>
                      <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full transition-all duration-300"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
