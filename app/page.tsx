"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface Transaction {
  _id: string;
  title?: string;
  description?: string;
  amount: number;
  type: "income" | "expense";
  category?: string;
  paymentMode?: "Cash" | "UPI" | "Card" | "Others";
  date?: string;
  createdAt?: string;
}

type UserRole = "admin" | "manager" | "employee" | "guest";

interface UserProfile {
  name: string;
  email: string;
  role?: UserRole;
}

const DEFAULT_CATEGORIES = [
  "General",
  "Food & Dining",
  "Travel",
  "Bills & Rent",
  "Shopping",
  "Salary",
  "Freelance",
  "Others",
];

export default function DashboardPage() {
  const router = useRouter();
  const todayStr = new Date().toISOString().split("T")[0];

  const [user, setUser] = useState<UserProfile | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [showNewCatInput, setShowNewCatInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [catSaving, setCatSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [modeFilter, setModeFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [exportRange, setExportRange] = useState<"2d" | "7d" | "30d" | "all" | "custom">("30d");
  const [exportFrom, setExportFrom] = useState(todayStr);
  const [exportTo, setExportTo] = useState(todayStr);

  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    type: "expense" as "income" | "expense",
    category: "General",
    paymentMode: "UPI" as "Cash" | "UPI" | "Card" | "Others",
    date: todayStr,
  });

  const userRole: UserRole = user?.role || "admin";
  const canAddOrEdit = userRole !== "guest";
  const canDelete = userRole === "admin" || userRole === "manager";
  const canCreateCategory = userRole === "admin" || userRole === "manager";

  useEffect(() => {
    const savedTheme = localStorage.getItem("mm_theme");
    if (savedTheme === "dark") setDarkMode(true);
  }, []);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem("mm_theme", next ? "dark" : "light");
      return next;
    });
  };

  const fetchUserProfile = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await fetch("/api/categories");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
      }
    } catch (error) {
      console.error("Error fetching categories:", error);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch("/api/transactions");
      const data = await res.json();
      if (Array.isArray(data)) {
        setTransactions(data);
      }
    } catch (error) {
      console.error("Error fetching transactions:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserProfile();
    fetchCategories();
    fetchTransactions();
  }, []);

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) return;
    setCatSaving(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newCategoryName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Could not add category");
        return;
      }
      const created = newCategoryName.trim();
      setNewCategoryName("");
      setShowNewCatInput(false);
      await fetchCategories();
      setFormData((prev) => ({ ...prev, category: created }));
    } finally {
      setCatSaving(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setFormData({
      title: "",
      amount: "",
      type: "expense",
      category: "General",
      paymentMode: "UPI",
      date: todayStr,
    });
  };

  const handleSubmitTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddOrEdit || !formData.title || !formData.amount) return;

    setSubmitting(true);
    try {
      const url = editingId ? `/api/transactions/${editingId}` : "/api/transactions";
      const method = editingId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: formData.title,
          description: formData.title,
          amount: Number(formData.amount),
          type: formData.type,
          category: formData.category,
          paymentMode: formData.paymentMode,
          date: formData.date,
        }),
      });

      if (res.ok) {
        resetForm();
        fetchTransactions();
      } else {
        const data = await res.json();
        alert(data.error || "Action not allowed");
      }
    } catch (error) {
      console.error("Error saving transaction:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditClick = (item: Transaction) => {
    if (!canAddOrEdit) return;
    const itemDate = item.date || item.createdAt || todayStr;
    setEditingId(item._id);
    setFormData({
      title: item.title || item.description || "",
      amount: String(item.amount),
      type: item.type,
      category: item.category || "General",
      paymentMode: item.paymentMode || "UPI",
      date: new Date(itemDate).toISOString().split("T")[0],
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id: string) => {
    if (!canDelete) return;
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (res.ok) {
        setTransactions((prev) => prev.filter((item) => item._id !== id));
        if (editingId === id) resetForm();
      } else {
        const data = await res.json();
        alert(data.error || "Delete not allowed");
      }
    } catch (error) {
      console.error("Error deleting transaction:", error);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const handleDownloadCSV = () => {
    const now = new Date();
    const listToExport = transactions.filter((t) => {
      const txDate = new Date(t.date || t.createdAt || todayStr);
      const txDateStr = txDate.toISOString().split("T")[0];

      if (exportRange === "2d") {
        const d = new Date(now);
        d.setDate(now.getDate() - 2);
        return txDate >= d;
      }
      if (exportRange === "7d") {
        const d = new Date(now);
        d.setDate(now.getDate() - 7);
        return txDate >= d;
      }
      if (exportRange === "30d") {
        const d = new Date(now);
        d.setDate(now.getDate() - 30);
        return txDate >= d;
      }
      if (exportRange === "custom") {
        return txDateStr >= exportFrom && txDateStr <= exportTo;
      }
      return true;
    });

    if (listToExport.length === 0) {
      alert("Is date range mein koi transaction nahi mili!");
      return;
    }

    const headers = ["Date", "Title", "Category", "Payment Mode", "Type", "Amount (INR)"];
    const rows = listToExport.map((t) => {
      const d = new Date(t.date || t.createdAt || todayStr).toLocaleDateString("en-IN");
      const title = `"${(t.title || t.description || "").replace(/"/g, '""')}"`;
      return [d, title, t.category || "General", t.paymentMode || "UPI", t.type, t.amount].join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
    const link = document.createElement("a");
    link.href = encodeURI(csvContent);
    link.download = `statement-${exportRange}-${todayStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSidebarOpen(false);
  };

  const filteredTransactions = transactions.filter((t) => {
    const matchesType = filter === "all" ? true : t.type === filter;
    const matchesMode =
      modeFilter === "All" ? true : (t.paymentMode || "UPI") === modeFilter;
    const text = `${t.title || ""} ${t.category || ""} ${t.paymentMode || ""}`.toLowerCase();
    const matchesSearch = text.includes(searchQuery.toLowerCase());
    return matchesType && matchesMode && matchesSearch;
  });

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const totalBalance = totalIncome - totalExpense;

  const getModeTotal = (mode: string) =>
    transactions
      .filter((t) => t.type === "expense" && (t.paymentMode || "UPI") === mode)
      .reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  return (
    <div
      className={
        "min-h-screen flex flex-col md:flex-row transition-colors duration-200 " +
        (darkMode ? "bg-slate-950 text-slate-100" : "bg-[#F3F4F1] text-stone-800")
      }
    >
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-20 md:hidden"
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={
          "fixed md:sticky top-0 left-0 z-30 h-screen border-r flex flex-col justify-between overflow-y-auto transition-all duration-200 " +
          (darkMode
            ? "bg-slate-900 border-slate-800 "
            : "bg-[#FAF9F6] border-stone-200/80 ") +
          (sidebarCollapsed ? "md:w-20 p-3 " : "w-72 p-5 ") +
          (sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0")
        }
      >
        <div className="space-y-4">
          {/* Brand Logo + Collapse Toggle */}
          <div
            className={
              "flex items-center pb-2 " +
              (sidebarCollapsed ? "justify-center flex-col gap-2.5" : "justify-between")
            }
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-700 text-white font-bold text-lg flex items-center justify-center shadow-sm shrink-0">
                ₹
              </div>
              {!sidebarCollapsed && (
                <div>
                  <h1
                    className={
                      "text-base font-bold tracking-tight leading-none " +
                      (darkMode ? "text-slate-100" : "text-stone-800")
                    }
                  >
                    Money Manager
                  </h1>
                  <p className="text-[11px] text-slate-400 mt-1">Finance Tracker</p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              className={
                "hidden md:flex items-center justify-center w-7 h-7 border rounded-lg text-xs transition cursor-pointer " +
                (darkMode
                  ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                  : "bg-stone-100 hover:bg-stone-200/80 border-stone-200 text-stone-600")
              }
            >
              {sidebarCollapsed ? "▶" : "◀"}
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="md:hidden p-1.5 text-slate-400 hover:text-slate-200 rounded-lg"
            >
              ✕
            </button>
          </div>

          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-3 pt-2">
              <Link
                href="/members"
                title="Team Members & Roles"
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-teal-400"
                    : "bg-stone-100 hover:bg-teal-50 border-stone-200 text-stone-700")
                }
              >
                👥
              </Link>

              <button
                type="button"
                onClick={toggleDarkMode}
                title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300"
                    : "bg-stone-100 hover:bg-stone-200/70 border-stone-200 text-stone-700")
                }
              >
                {darkMode ? "☀️" : "🌙"}
              </button>

              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title="Expense by Mode"
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                    : "bg-stone-100 hover:bg-teal-50 border-stone-200 text-stone-700")
                }
              >
                💳
              </button>

              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title="Export CSV Statement"
                className={
                  "w-11 h-11 rounded-xl border flex items-center justify-center text-base font-bold transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800 hover:bg-slate-700 border-slate-700 text-teal-400"
                    : "bg-stone-100 hover:bg-teal-50 border-stone-200 text-stone-700")
                }
              >
                ⬇
              </button>
            </div>
          ) : (
            <>
              {/* Members Management Navigation */}
              <Link
                href="/members"
                className={
                  "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition " +
                  (darkMode
                    ? "bg-teal-950/50 border-teal-800/70 text-teal-300 hover:bg-teal-950"
                    : "bg-teal-50/90 border-teal-200/80 text-teal-800 hover:bg-teal-100/70")
                }
              >
                <span>👥 Team Members & Roles</span>
                <span className="text-[11px]">→</span>
              </Link>

              {/* Dark / Light Theme Switcher */}
              <button
                type="button"
                onClick={toggleDarkMode}
                className={
                  "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer " +
                  (darkMode
                    ? "bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800"
                    : "bg-stone-100/80 border-stone-200/80 text-stone-700 hover:bg-stone-200/60")
                }
              >
                <span>{darkMode ? "☀️ Light Mode" : "🌙 Dark Mode"}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-teal-700/15 text-teal-600 font-bold">
                  {darkMode ? "ON" : "OFF"}
                </span>
              </button>

              {/* 2x2 Expense by Mode */}
              <div
                className={
                  "border rounded-2xl p-3.5 " +
                  (darkMode
                    ? "bg-slate-800/50 border-slate-800"
                    : "bg-stone-100/80 border-stone-200/70")
                }
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                  Expense by Mode
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["UPI", "Cash", "Card", "Others"] as const).map((m) => (
                    <div
                      key={m}
                      className={
                        "border rounded-xl px-2.5 py-2 " +
                        (darkMode
                          ? "bg-slate-900 border-slate-800"
                          : "bg-[#FAF9F6] border-stone-200/70")
                      }
                    >
                      <p className="text-[10px] font-medium text-slate-400">{m}</p>
                      <p
                        className={
                          "text-xs font-bold mt-0.5 " +
                          (darkMode ? "text-slate-100" : "text-stone-800")
                        }
                      >
                        ₹{getModeTotal(m).toLocaleString("en-IN")}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Export Statement (.csv) */}
              <div
                className={
                  "border rounded-2xl p-3.5 space-y-2.5 " +
                  (darkMode
                    ? "bg-slate-800/50 border-slate-800"
                    : "bg-stone-100/80 border-stone-200/70")
                }
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Export Statement
                  </p>
                  <p className="text-[11px] text-slate-400">Download CSV report</p>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "2d", label: "Last 2 Days" },
                      { id: "7d", label: "Last 7 Days" },
                      { id: "30d", label: "Last 1 Month" },
                      { id: "all", label: "All Time" },
                      { id: "custom", label: "Custom Date Range" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportRange(opt.id)}
                      className={
                        "py-1.5 px-2 text-[11px] font-semibold rounded-lg border transition cursor-pointer " +
                        (opt.id === "custom" ? "col-span-2 " : "") +
                        (exportRange === opt.id
                          ? "bg-teal-700 text-white border-teal-700"
                          : darkMode
                          ? "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
                          : "bg-[#FAF9F6] text-stone-600 border-stone-200 hover:bg-stone-200/60")
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {exportRange === "custom" && (
                  <div className="space-y-2 pt-2 border-t border-slate-700/30">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        From Date
                      </label>
                      <input
                        type="date"
                        value={exportFrom}
                        onChange={(e) => setExportFrom(e.target.value)}
                        className={
                          "w-full px-2.5 py-1.5 border rounded-lg text-xs " +
                          (darkMode
                            ? "bg-slate-900 border-slate-700 text-slate-100"
                            : "bg-[#FAF9F6] border-stone-200 text-stone-800")
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-400 mb-1">
                        To Date
                      </label>
                      <input
                        type="date"
                        value={exportTo}
                        onChange={(e) => setExportTo(e.target.value)}
                        className={
                          "w-full px-2.5 py-1.5 border rounded-lg text-xs " +
                          (darkMode
                            ? "bg-slate-900 border-slate-700 text-slate-100"
                            : "bg-[#FAF9F6] border-stone-200 text-stone-800")
                        }
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleDownloadCSV}
                  className="w-full py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-xl shadow-xs transition cursor-pointer"
                >
                  ⬇ Download CSV
                </button>
              </div>
            </>
          )}
        </div>

        {/* Bottom Profile + Role Badge + Logout */}
        <div
          className={
            "pt-3 mt-4 border-t " +
            (darkMode ? "border-slate-800 " : "border-stone-200/80 ") +
            (sidebarCollapsed ? "flex flex-col items-center gap-2.5" : "space-y-2")
          }
        >
          {user &&
            (sidebarCollapsed ? (
              <div
                title={`${user.name} (${userRole.toUpperCase()})`}
                className="w-10 h-10 rounded-xl bg-teal-700 text-white font-bold text-sm flex items-center justify-center uppercase cursor-default"
              >
                {user.name?.charAt(0) || "U"}
              </div>
            ) : (
              <div
                className={
                  "flex items-center gap-2.5 p-2.5 border rounded-xl " +
                  (darkMode
                    ? "bg-slate-800/70 border-slate-700"
                    : "bg-stone-100/90 border-stone-200/70")
                }
              >
                <div className="w-8 h-8 rounded-lg bg-teal-700 text-white font-bold text-xs flex items-center justify-center uppercase shrink-0">
                  {user.name?.charAt(0) || "U"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p
                      className={
                        "text-xs font-bold truncate " +
                        (darkMode ? "text-slate-100" : "text-stone-800")
                      }
                    >
                      {user.name}
                    </p>
                    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase rounded bg-teal-700/15 text-teal-600 shrink-0">
                      {userRole}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
                </div>
              </div>
            ))}

          <button
            onClick={handleLogout}
            title="Logout Account"
            className={
              (sidebarCollapsed
                ? "w-10 h-10 flex items-center justify-center text-sm font-bold "
                : "w-full py-2 text-xs font-semibold ") +
              "border rounded-xl transition cursor-pointer " +
              (darkMode
                ? "bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-400 border-slate-700"
                : "bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-700 border-stone-200")
            }
          >
            {sidebarCollapsed ? "⎋" : "Logout Account"}
          </button>
        </div>
      </aside>

      {/* Right Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Slim Mobile Top Bar */}
        <header
          className={
            "md:hidden sticky top-0 z-10 backdrop-blur-md border-b px-4 h-14 flex items-center justify-between " +
            (darkMode
              ? "bg-slate-900/90 border-slate-800"
              : "bg-[#FAF9F6]/90 border-stone-200/80")
          }
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white font-bold flex items-center justify-center">
              ₹
            </div>
            <span
              className={
                "font-bold text-sm " +
                (darkMode ? "text-slate-100" : "text-stone-800")
              }
            >
              Money Manager
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/members"
              className="p-2 border rounded-lg text-xs font-semibold bg-teal-700 text-white border-teal-700"
            >
              👥
            </Link>
            <button
              type="button"
              onClick={toggleDarkMode}
              className={
                "p-2 border rounded-lg text-xs " +
                (darkMode
                  ? "bg-slate-800 border-slate-700 text-amber-300"
                  : "bg-stone-100 border-stone-200 text-stone-700")
              }
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className={
                "p-2 border rounded-lg text-sm font-bold " +
                (darkMode
                  ? "bg-slate-800 border-slate-700 text-slate-200"
                  : "bg-stone-100 border-stone-200 text-stone-700")
              }
            >
              ☰
            </button>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* 3 Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Total Balance
              </p>
              <h2
                className={
                  "text-2xl sm:text-3xl font-bold mt-2 tracking-tight " +
                  (totalBalance >= 0
                    ? darkMode
                      ? "text-slate-100"
                      : "text-stone-800"
                    : "text-rose-600")
                }
              >
                ₹{totalBalance.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Available net funds</p>
            </div>

            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Income
                </p>
                <span
                  className={
                    "px-2 py-0.5 text-[11px] font-semibold border rounded-lg " +
                    (darkMode
                      ? "bg-teal-950/60 text-teal-400 border-teal-800/60"
                      : "bg-teal-50 text-teal-800 border-teal-200/60")
                  }
                >
                  + Credit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-teal-600 mt-2 tracking-tight">
                ₹{totalIncome.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Total earnings recorded</p>
            </div>

            <div
              className={
                "border rounded-2xl p-5 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Total Expense
                </p>
                <span
                  className={
                    "px-2 py-0.5 text-[11px] font-semibold border rounded-lg " +
                    (darkMode
                      ? "bg-rose-950/60 text-rose-400 border-rose-800/60"
                      : "bg-rose-50 text-rose-700 border-rose-200/60")
                  }
                >
                  - Debit
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-rose-600 mt-2 tracking-tight">
                ₹{totalExpense.toLocaleString("en-IN")}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5">Total spending recorded</p>
            </div>
          </section>

          {/* Form + History Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Add / Edit Transaction Card (Hidden for Guest) */}
            <div
              className={
                "lg:col-span-4 border rounded-2xl p-5 sm:p-6 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              {!canAddOrEdit ? (
                <div className="py-6 text-center space-y-2.5">
                  <div className="text-3xl">👀</div>
                  <h3 className="text-base font-bold">Read-Only Guest Access</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    You are signed in as a <strong>Guest</strong>. You can view all workspace transactions, but adding, editing, or deleting entries is restricted.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-4">
                    <h3
                      className={
                        "text-base font-bold " +
                        (darkMode ? "text-slate-100" : "text-stone-800")
                      }
                    >
                      {editingId ? "Edit Transaction" : "Add New Transaction"}
                    </h3>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetForm}
                        className="text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSubmitTransaction} className="space-y-4">
                    <div
                      className={
                        "grid grid-cols-2 gap-1.5 p-1 rounded-xl " +
                        (darkMode ? "bg-slate-800" : "bg-stone-200/70")
                      }
                    >
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: "expense" })}
                        className={
                          "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                          (formData.type === "expense"
                            ? darkMode
                              ? "bg-slate-900 text-rose-400 shadow-sm"
                              : "bg-[#FAF9F6] text-rose-700 shadow-sm"
                            : "text-slate-400 hover:text-slate-600")
                        }
                      >
                        Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: "income" })}
                        className={
                          "py-2 text-xs font-semibold rounded-lg transition cursor-pointer " +
                          (formData.type === "income"
                            ? darkMode
                              ? "bg-slate-900 text-teal-400 shadow-sm"
                              : "bg-[#FAF9F6] text-teal-700 shadow-sm"
                            : "text-slate-400 hover:text-slate-600")
                        }
                      >
                        Income
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Title / Description
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Grocery, Salary, Rent"
                        className={
                          "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                          (darkMode
                            ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                            : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                        }
                        value={formData.title}
                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                          Amount (₹)
                        </label>
                        <input
                          type="number"
                          required
                          min="1"
                          placeholder="500"
                          className={
                            "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400 focus:bg-white")
                          }
                          value={formData.amount}
                          onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                          Date
                        </label>
                        <input
                          type="date"
                          required
                          value={formData.date}
                          onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                          className={
                            "w-full px-3.5 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 focus:bg-white")
                          }
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Category
                        </label>
                        {canCreateCategory && (
                          <button
                            type="button"
                            onClick={() => setShowNewCatInput((v) => !v)}
                            className="text-[11px] font-semibold text-teal-600 hover:underline cursor-pointer"
                          >
                            {showNewCatInput ? "Cancel" : "+ New Category"}
                          </button>
                        )}
                      </div>

                      {showNewCatInput && canCreateCategory && (
                        <div className="flex gap-1.5 mb-2">
                          <input
                            type="text"
                            placeholder="Category name..."
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            className={
                              "flex-1 px-3 py-1.5 border rounded-lg text-xs focus:outline-none focus:border-teal-600 " +
                              (darkMode
                                ? "bg-slate-800 border-slate-700 text-slate-100"
                                : "bg-white border-stone-200 text-stone-800")
                            }
                          />
                          <button
                            type="button"
                            disabled={catSaving}
                            onClick={handleCreateCategory}
                            className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            {catSaving ? "..." : "Add"}
                          </button>
                        </div>
                      )}

                      <div className="relative">
                        <select
                          className={
                            "appearance-none w-full pl-3.5 pr-9 py-2.5 border rounded-xl text-sm focus:outline-none focus:border-teal-600 transition cursor-pointer " +
                            (darkMode
                              ? "bg-slate-800/80 border-slate-700 text-slate-100 focus:bg-slate-800"
                              : "bg-stone-100/80 border-stone-200 text-stone-800 focus:bg-white")
                          }
                          value={formData.category}
                          onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                        >
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-slate-400 text-xs">
                          ▾
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Payment Mode
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(["UPI", "Cash", "Card", "Others"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setFormData({ ...formData, paymentMode: mode })}
                            className={
                              "py-2 text-xs font-semibold rounded-xl border transition cursor-pointer " +
                              (formData.paymentMode === mode
                                ? "bg-teal-700 text-white border-teal-700 shadow-xs"
                                : darkMode
                                ? "bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800"
                                : "bg-stone-100/80 text-stone-600 border-stone-200 hover:bg-stone-200/70")
                            }
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-50 cursor-pointer"
                    >
                      {submitting
                        ? "Saving..."
                        : editingId
                        ? "Update Entry"
                        : "+ Add Transaction"}
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Right: Recent Transactions History */}
            <div
              className={
                "lg:col-span-8 border rounded-2xl p-5 sm:p-6 space-y-4 " +
                (darkMode
                  ? "bg-slate-900 border-slate-800"
                  : "bg-[#FAF9F6] border-stone-200/80")
              }
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3
                  className={
                    "text-base font-bold " +
                    (darkMode ? "text-slate-100" : "text-stone-800")
                  }
                >
                  Recent Transactions ({filteredTransactions.length})
                </h3>

                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "income", "expense"] as const).map((typeOpt) => (
                    <button
                      key={typeOpt}
                      type="button"
                      onClick={() => setFilter(typeOpt)}
                      className={
                        "px-3 py-1 text-xs font-semibold rounded-lg capitalize transition cursor-pointer " +
                        (filter === typeOpt
                          ? "bg-teal-700 text-white"
                          : darkMode
                          ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          : "bg-stone-200/70 text-stone-600 hover:bg-stone-200")
                      }
                    >
                      {typeOpt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  placeholder="Search by title, category or mode..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={
                    "flex-1 px-3.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-teal-600 " +
                    (darkMode
                      ? "bg-slate-800/80 border-slate-700 text-slate-100 placeholder:text-slate-500"
                      : "bg-stone-100/80 border-stone-200 text-stone-800 placeholder:text-stone-400")
                  }
                />
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className={
                    "px-3 py-2 border rounded-xl text-xs font-semibold cursor-pointer " +
                    (darkMode
                      ? "bg-slate-800/80 border-slate-700 text-slate-200"
                      : "bg-stone-100/80 border-stone-200 text-stone-700")
                  }
                >
                  <option value="All">All Modes</option>
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {loading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading transactions...
                </div>
              ) : filteredTransactions.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-semibold text-slate-500">
                    No matching transactions
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Add an entry or adjust your filters.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredTransactions.map((item) => {
                    const displayDate = item.date || item.createdAt;
                    const formattedDate = displayDate
                      ? new Date(displayDate).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "";

                    return (
                      <div
                        key={item._id}
                        className={
                          "flex items-center justify-between gap-3 p-3.5 sm:p-4 border rounded-xl transition " +
                          (darkMode
                            ? "bg-slate-800/50 hover:bg-slate-800/80 border-slate-800"
                            : "bg-stone-100/70 hover:bg-stone-100 border-stone-200/60")
                        }
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={
                              "w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 " +
                              (item.type === "income"
                                ? "bg-teal-700/15 text-teal-600"
                                : "bg-rose-700/15 text-rose-600")
                            }
                          >
                            {item.type === "income" ? "↓" : "↑"}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={
                                "text-sm font-semibold truncate " +
                                (darkMode ? "text-slate-100" : "text-stone-800")
                              }
                            >
                              {item.title || item.description || "Transaction"}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-1">
                              <span>{item.category || "General"}</span>
                              <span>•</span>
                              <span
                                className={
                                  "px-2 py-0.5 text-[11px] font-semibold border rounded-md " +
                                  (darkMode
                                    ? "bg-slate-900 border-slate-700 text-slate-300"
                                    : "bg-white border-stone-200 text-stone-700")
                                }
                              >
                                {item.paymentMode || "UPI"}
                              </span>
                              {formattedDate && (
                                <span className="text-[11px] text-slate-400">
                                  • {formattedDate}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={
                              "text-sm sm:text-base font-bold mr-1 " +
                              (item.type === "income" ? "text-teal-600" : "text-rose-600")
                            }
                          >
                            {item.type === "income" ? "+" : "-"}₹
                            {Number(item.amount).toLocaleString("en-IN")}
                          </span>

                          {canAddOrEdit && (
                            <button
                              onClick={() => handleEditClick(item)}
                              title="Edit"
                              className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-teal-500/10 rounded-lg transition cursor-pointer"
                            >
                              ✎
                            </button>
                          )}

                          {canDelete && (
                            <button
                              onClick={() => handleDelete(item._id)}
                              title="Delete"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
