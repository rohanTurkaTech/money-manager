"use client";

import Link from "next/link";

interface SidebarPieChartProps {
  totalBalance: number;
  totalIncome: number;
  totalExpense: number;
  darkMode: boolean;
}

export default function SidebarPieChart({
  totalBalance,
  totalIncome,
  totalExpense,
  darkMode,
}: SidebarPieChartProps) {
  const totalFlow = Math.max(1, totalIncome + totalExpense);
  const incomePct = totalIncome + totalExpense > 0 ? Math.round((totalIncome / totalFlow) * 100) : 0;
  const expensePct = totalIncome + totalExpense > 0 ? 100 - incomePct : 0;

  return (
    <Link
      href="/analytics"
      title="Click to open Full Visual Analytics"
      className={
        "block border rounded-2xl p-3.5 space-y-3 transition group cursor-pointer " +
        (darkMode
          ? "bg-slate-800/50 hover:bg-slate-800 border-slate-800 hover:border-teal-700/60"
          : "bg-stone-100/80 hover:bg-white border-stone-200/70 hover:border-teal-300")
      }
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Visual Analytics
          </p>
          <p className="text-[11px] text-teal-600 font-semibold group-hover:underline">
            View Full Charts →
          </p>
        </div>
        <span className="text-xs px-2 py-1 rounded-lg bg-teal-700/15 text-teal-600 font-bold">
          📊
        </span>
      </div>

      {/* Clean 2-Color Donut Chart (Income vs Expense) */}
      <div className="flex items-center gap-3">
        <div
          className="w-20 h-20 rounded-full flex items-center justify-center shrink-0 shadow-xs"
          style={{
            background:
              totalIncome + totalExpense === 0
                ? "#cbd5e1"
                : `conic-gradient(#0d9488 0% ${incomePct}%, #e11d48 ${incomePct}% 100%)`,
          }}
        >
          <div
            className={
              "w-12 h-12 rounded-full flex flex-col items-center justify-center text-center " +
              (darkMode ? "bg-slate-900 text-slate-100" : "bg-[#FAF9F6] text-stone-800")
            }
          >
            <span className="text-[10px] font-bold leading-none">{incomePct}%</span>
            <span className="text-[8px] text-slate-400 mt-0.5">Saved</span>
          </div>
        </div>

        <div className="space-y-1.5 min-w-0 flex-1 text-[11px]">
          <div>
            <p className="text-[10px] text-slate-400 font-medium">Net Balance</p>
            <p className="font-bold truncate">₹{totalBalance.toLocaleString("en-IN")}</p>
          </div>
          <div className="flex items-center justify-between text-teal-600 font-semibold">
            <span>● Income</span>
            <span>{incomePct}%</span>
          </div>
          <div className="flex items-center justify-between text-rose-500 font-semibold">
            <span>● Expense</span>
            <span>{expensePct}%</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
