"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Transaction, TransactionType } from "@/types/transaction";
import {
  exportTransactionsJson,
  parseTransactionsJson,
} from "@/lib/storage";

const INCOME_CATEGORIES = ["Salary", "Freelance", "Business", "Gift", "Other"];
const EXPENSE_CATEGORIES = [
  "Food",
  "Rent",
  "Transport",
  "Bills",
  "Shopping",
  "Health",
  "Other",
];

function formatINR(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function HomePage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [type, setType] = useState<TransactionType>("expense");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [viewFilter, setViewFilter] = useState<"all" | TransactionType>("all");
  const [message, setMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 1. पेज लोड होते ही MongoDB API से डेटा लाना
  useEffect(() => {
    async function fetchTransactions() {
      try {
        const res = await fetch("/api/transactions");
        if (res.ok) {
          const data = await res.json();
          // MongoDB की _id को id में मैप करना
          const formatted = data.map((item: any) => ({
            ...item,
            id: item._id || item.id,
          }));
          setTransactions(formatted);
        }
      } catch {
        setMessage("Failed to load transactions from database.");
      }
    }
    fetchTransactions();
  }, []);

  function handleTypeChange(nextType: TransactionType) {
    setType(nextType);
    setCategory(nextType === "income" ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
  }

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;

    for (const item of transactions) {
      if (item.type === "income") {
        income += item.amount;
      } else {
        expense += item.amount;
      }
    }

    return {
      income,
      expense,
      balance: income - expense,
    };
  }, [transactions]);

  const filteredList = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
    if (viewFilter === "all") return sorted;
    return sorted.filter((item) => item.type === viewFilter);
  }, [transactions, viewFilter]);

  // 2. नई एंट्री सीधे MongoDB में Save करना
  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) {
      setMessage("Please enter a valid title and an amount greater than 0.");
      return;
    }

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          amount: num,
          type,
          category,
          date,
        }),
      });

      if (!res.ok) throw new Error("Failed");

      const created = await res.json();
      const newEntry: Transaction = {
        ...created,
        id: created._id || created.id,
      };

      setTransactions((prev) => [newEntry, ...prev]);
      setTitle("");
      setAmount("");
      setMessage(
        type === "income"
          ? `Added ${formatINR(num)} to Income (Saved to MongoDB).`
          : `Added ${formatINR(num)} to Expense (Saved to MongoDB).`
      );
    } catch {
      setMessage("Error saving transaction to MongoDB.");
    }
  }

  // 3. MongoDB से एंट्री Delete करना
  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/transactions/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setTransactions((prev) => prev.filter((item) => item.id !== id));
        setMessage("Entry deleted from MongoDB.");
      }
    } catch {
      setMessage("Failed to delete entry.");
    }
  }

  function handleExport() {
    const json = exportTransactionsJson(transactions);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `money-manager-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage("Backup JSON downloaded.");
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = parseTransactionsJson(text);
      setTransactions(loaded);
      setMessage(`Imported ${loaded.length} entries from "${file.name}".`);
    } catch {
      setMessage("Invalid JSON backup file. Please choose a valid export file.");
    } finally {
      e.target.value = "";
    }
  }

  const categoryOptions = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="mm-page">
      <style>{`
        .mm-page {
          min-height: 100vh;
          background: #0b1020;
          color: #f1f5f9;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          padding: 32px 16px;
        }
        .mm-container {
          max-width: 900px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .mm-card {
          background: #131b2e;
          border: 1px solid #24304d;
          border-radius: 16px;
          padding: 20px;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.25);
        }
        .mm-header {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
        }
        .mm-title {
          margin: 0;
          font-size: 24px;
          font-weight: 700;
          color: #ffffff;
        }
        .mm-subtitle {
          margin: 4px 0 0;
          font-size: 13px;
          color: #94a3b8;
        }
        .mm-actions {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }
        .mm-btn {
          border: 1px solid #334155;
          background: #1e293b;
          color: #f8fafc;
          padding: 9px 14px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .mm-btn:hover {
          background: #2b3a52;
        }
        .mm-btn-primary {
          background: #4f46e5;
          border-color: #6366f1;
          color: #ffffff;
        }
        .mm-btn-primary:hover {
          background: #4338ca;
        }
        .mm-banner {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          background: rgba(79, 70, 229, 0.15);
          border: 1px solid rgba(129, 140, 248, 0.4);
          color: #e0e7ff;
          padding: 12px 16px;
          border-radius: 12px;
          font-size: 13px;
        }
        .mm-grid-3 {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 14px;
        }
        .mm-kpi-label {
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #94a3b8;
          margin: 0 0 8px;
          font-weight: 600;
        }
        .mm-kpi-value {
          font-size: 26px;
          font-weight: 700;
          margin: 0;
        }
        .mm-kpi-hint {
          font-size: 12px;
          color: #64748b;
          margin: 6px 0 0;
        }
        .mm-income-text {
          color: #34d399;
        }
        .mm-expense-text {
          color: #fb7185;
        }
        .mm-section-title {
          margin: 0 0 14px;
          font-size: 17px;
          font-weight: 700;
          color: #ffffff;
        }
        .mm-type-toggle {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-bottom: 14px;
        }
        .mm-type-btn {
          padding: 11px 14px;
          border-radius: 10px;
          border: 1px solid #334155;
          background: #0d1324;
          color: #cbd5e1;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .mm-type-income-active {
          background: rgba(16, 185, 129, 0.16);
          border-color: #34d399;
          color: #6ee7b7;
        }
        .mm-type-expense-active {
          background: rgba(244, 63, 94, 0.16);
          border-color: #fb7185;
          color: #fda4af;
        }
        .mm-form-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          margin-bottom: 14px;
        }
        .mm-input,
        .mm-select {
          width: 100%;
          box-sizing: border-box;
          background: #0d1324;
          color: #f8fafc;
          border: 1px solid #334155;
          border-radius: 10px;
          padding: 10px 12px;
          font-size: 14px;
          outline: none;
        }
        .mm-input:focus,
        .mm-select:focus {
          border-color: #6366f1;
        }
        .mm-submit {
          width: 100%;
          padding: 12px;
          border-radius: 10px;
          border: none;
          background: #4f46e5;
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
        }
        .mm-submit:hover {
          background: #4338ca;
        }
        .mm-list-header {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin-bottom: 14px;
        }
        .mm-tabs {
          display: flex;
          gap: 6px;
          background: #0d1324;
          padding: 4px;
          border-radius: 10px;
          border: 1px solid #24304d;
        }
        .mm-tab {
          border: none;
          background: transparent;
          color: #94a3b8;
          padding: 6px 12px;
          border-radius: 7px;
          font-size: 12px;
          font-weight: 600;
          text-transform: capitalize;
          cursor: pointer;
        }
        .mm-tab-active {
          background: #4f46e5;
          color: #ffffff;
        }
        .mm-list {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .mm-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          background: #0d1324;
          border: 1px solid #1e293b;
          border-radius: 12px;
          padding: 12px 14px;
        }
        .mm-item-title {
          margin: 0;
          font-size: 14px;
          font-weight: 600;
          color: #ffffff;
        }
        .mm-item-meta {
          margin: 3px 0 0;
          font-size: 12px;
          color: #94a3b8;
        }
        .mm-item-right {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .mm-item-amount {
          font-size: 14px;
          font-weight: 700;
        }
        .mm-del-btn {
          border: 1px solid rgba(251, 113, 133, 0.35);
          background: rgba(244, 63, 94, 0.1);
          color: #fda4af;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 12px;
          cursor: pointer;
        }
        .mm-del-btn:hover {
          background: rgba(244, 63, 94, 0.22);
        }
        .mm-empty {
          text-align: center;
          color: #94a3b8;
          font-size: 13px;
          padding: 24px 12px;
        }
      `}</style>

      <div className="mm-container">
        <header className="mm-card mm-header">
          <div>
            <h1 className="mm-title">Money Manager</h1>
            <p className="mm-subtitle">
              Offline static app • Stored in browser storage • Backup & sync via JSON
            </p>
          </div>
          <div className="mm-actions">
            <button type="button" onClick={handleExport} className="mm-btn">
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mm-btn mm-btn-primary"
            >
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImport}
              style={{ display: "none" }}
            />
          </div>
        </header>

        {message && (
          <div className="mm-banner">
            <span>{message}</span>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="mm-btn"
              style={{ padding: "4px 10px", fontSize: "12px" }}
            >
              Dismiss
            </button>
          </div>
        )}

        <section className="mm-grid-3">
          <div className="mm-card">
            <p className="mm-kpi-label">Net Balance</p>
            <p className="mm-kpi-value">{formatINR(totals.balance)}</p>
            <p className="mm-kpi-hint">Total Income minus Total Expense</p>
          </div>

          <div className="mm-card">
            <p className="mm-kpi-label mm-income-text">Total Income (+)</p>
            <p className="mm-kpi-value mm-income-text">+{formatINR(totals.income)}</p>
            <p className="mm-kpi-hint">Money received</p>
          </div>

          <div className="mm-card">
            <p className="mm-kpi-label mm-expense-text">Total Expense (-)</p>
            <p className="mm-kpi-value mm-expense-text">-{formatINR(totals.expense)}</p>
            <p className="mm-kpi-hint">Money spent</p>
          </div>
        </section>

        <form onSubmit={handleAdd} className="mm-card">
          <h2 className="mm-section-title">Add Income or Expense</h2>

          <div className="mm-type-toggle">
            <button
              type="button"
              onClick={() => handleTypeChange("income")}
              className={`mm-type-btn ${
                type === "income" ? "mm-type-income-active" : ""
              }`}
            >
              + Income (Money In)
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange("expense")}
              className={`mm-type-btn ${
                type === "expense" ? "mm-type-expense-active" : ""
              }`}
            >
              - Expense (Money Out)
            </button>
          </div>

          <div className="mm-form-grid">
            <input
              type="text"
              placeholder={
                type === "income" ? "e.g., Salary or Bonus" : "e.g., Food, Rent, Travel"
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mm-input"
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Amount in ₹"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mm-input"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mm-select"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mm-input"
            />
          </div>

          <button type="submit" className="mm-submit">
            {type === "income" ? "Save Income (+)" : "Save Expense (-)"}
          </button>
        </form>

        <section className="mm-card">
          <div className="mm-list-header">
            <h2 className="mm-section-title" style={{ margin: 0 }}>
              Your Entries ({filteredList.length})
            </h2>
            <div className="mm-tabs">
              {(["all", "income", "expense"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setViewFilter(tab)}
                  className={`mm-tab ${viewFilter === tab ? "mm-tab-active" : ""}`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {filteredList.length === 0 ? (
            <p className="mm-empty">No entries found for this filter.</p>
          ) : (
            <ul className="mm-list">
              {filteredList.map((item) => (
                <li key={item.id} className="mm-item">
                  <div>
                    <p className="mm-item-title">{item.title}</p>
                    <p className="mm-item-meta">
                      {item.type === "income" ? "Income" : "Expense"} • {item.category} •{" "}
                      {item.date}
                    </p>
                  </div>
                  <div className="mm-item-right">
                    <span
                      className={`mm-item-amount ${
                        item.type === "income" ? "mm-income-text" : "mm-expense-text"
                      }`}
                    >
                      {item.type === "income" ? "+" : "-"}
                      {formatINR(item.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="mm-del-btn"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}